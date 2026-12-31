import express, { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { queryOne, writeAuditLog } from './chessDb.ts';
import {
  getPerformanceDashboard,
  getStorageConfig,
  listRecentUploads,
  listStorageSnapshots,
  recordStorageSnapshot,
  runFullStorageAudit,
  saveStorageConfig,
} from './storageAuditService.ts';

interface AuthedRequest extends Request {
  userId?: string;
  userRole?: 'learner' | 'admin';
}

interface RouterDeps {
  requireAdmin: (req: AuthedRequest, res: Response, next: NextFunction) => void;
}

const configPatchSchema = z.object({
  budgetBytes: z.number().int().min(10 * 1024 * 1024).max(1000 * 1024 * 1024 * 1024).optional(),
  warningThresholds: z.array(z.number().int().min(1).max(100)).min(1).max(6).optional(),
  externalGcsBytes: z.number().int().min(0).max(10_000 * 1024 * 1024 * 1024).nullable().optional(),
  externalArtifactRegistryBytes: z.number().int().min(0).max(10_000 * 1024 * 1024 * 1024).nullable().optional(),
  externalVersionedBytes: z.number().int().min(0).max(10_000 * 1024 * 1024 * 1024).nullable().optional(),
  externalSoftDeletedBytes: z.number().int().min(0).max(10_000 * 1024 * 1024 * 1024).nullable().optional(),
  maxUploadBytes: z.number().int().min(100_000).max(10_000_000).optional(),
  deduplicateUploads: z.boolean().optional(),
  defaultUploadVisibility: z.enum(['private', 'public-read']).optional(),
});

function getActorName(userId?: string): string {
  if (!userId) return 'Admin';
  const row = queryOne<{ name: string }>('SELECT name FROM academy_users WHERE id = ?', [userId]);
  return row?.name || 'Admin';
}

export function createStorageAdminRouter(deps: RouterDeps) {
  const router = express.Router();
  const { requireAdmin } = deps;

  router.get('/api/admin/storage/audit', requireAdmin, (_req: AuthedRequest, res: Response) => {
    try {
      res.json(runFullStorageAudit());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Storage audit failed.' });
    }
  });

  router.get('/api/admin/performance/metrics', requireAdmin, (_req: AuthedRequest, res: Response) => {
    try {
      res.json(getPerformanceDashboard());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Performance metrics failed.' });
    }
  });

  router.get('/api/admin/storage/config', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ config: getStorageConfig() });
  });

  router.put('/api/admin/storage/config', requireAdmin, (req: AuthedRequest, res: Response) => {
    const parsed = configPatchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid storage configuration values.' });
      return;
    }
    const actorName = getActorName(req.userId);
    const patch = {
      ...parsed.data,
      externalLastUpdatedAt:
        parsed.data.externalGcsBytes !== undefined ||
        parsed.data.externalArtifactRegistryBytes !== undefined ||
        parsed.data.externalVersionedBytes !== undefined ||
        parsed.data.externalSoftDeletedBytes !== undefined
          ? new Date().toISOString()
          : undefined,
    };
    const next = saveStorageConfig(patch, req.userId || 'admin', actorName);
    res.json({ ok: true, config: next });
  });

  router.get('/api/admin/storage/snapshots', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ snapshots: listStorageSnapshots(60) });
  });

  router.post('/api/admin/storage/snapshots', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const snapshot = recordStorageSnapshot(req.userId || 'admin', getActorName(req.userId));
      res.status(201).json({ snapshot });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Failed to record snapshot.' });
    }
  });

  router.get('/api/admin/storage/uploads', requireAdmin, (req: AuthedRequest, res: Response) => {
    const limit = Math.max(1, Math.min(100, Number(req.query.limit || 40)));
    res.json({ uploads: listRecentUploads(limit) });
  });

  router.get('/api/admin/storage/export-report', requireAdmin, (req: AuthedRequest, res: Response) => {
    try {
      const report = runFullStorageAudit();
      writeAuditLog(
        req.userId || 'admin',
        getActorName(req.userId),
        'storage.report_exported',
        'storage_audit',
        `objects=${report.totals.objectCount}, workspaceBytes=${report.totals.totalWorkspaceBytes}`
      );
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="gambit-storage-audit-${new Date().toISOString().slice(0, 10)}.json"`
      );
      res.send(JSON.stringify(report, null, 2));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message || 'Report export failed.' });
    }
  });

  return router;
}
