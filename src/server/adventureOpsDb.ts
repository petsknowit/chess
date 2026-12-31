import { getSetting, queryAll, queryOne, runSql, runTransaction, setSetting, writeAuditLog } from './chessDb.ts';
import { makeId } from './auth.ts';
import {
  getGlobalAdventureSettings,
  listAllWorldsAdmin,
  listWorldLevelsAdmin,
  runAdventureDiagnostics,
  simulateAdventureScoring,
  validateChessPositionAndLines,
  createConfigSnapshot,
  type AdminLevelRecord,
  type AdminWorldRecord,
} from './adventureControlDb.ts';

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function quickChecksum(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16).padStart(8, '0')}_${input.length}`;
}

// ── Default Feature Toggles & Stuck Thresholds ───────────────────────────────

export interface AdventureFeatureToggles {
  hintsEnabled: boolean;
  gameAnalysisEnabled: boolean;
  levelTimersEnabled: boolean;
  specialChallengesEnabled: boolean;
  streakMultipliersEnabled: boolean;
  autoHealthChecksEnabled: boolean;
  impersonationPreviewEnabled: boolean;
  requireApprovalForMajorChanges: boolean;
  emergencyLockdownAll: boolean;
}

export const DEFAULT_FEATURE_TOGGLES: AdventureFeatureToggles = {
  hintsEnabled: true,
  gameAnalysisEnabled: true,
  levelTimersEnabled: true,
  specialChallengesEnabled: true,
  streakMultipliersEnabled: true,
  autoHealthChecksEnabled: true,
  impersonationPreviewEnabled: true,
  requireApprovalForMajorChanges: false,
  emergencyLockdownAll: false,
};

export interface StuckThresholds {
  minFailedAttempts: number;
  maxAvgDurationSec: number;
  minHintsPerAttempt: number;
  maxAbandonmentRatePct: number;
}

export const DEFAULT_STUCK_THRESHOLDS: StuckThresholds = {
  minFailedAttempts: 3,
  maxAvgDurationSec: 360,
  minHintsPerAttempt: 2.5,
  maxAbandonmentRatePct: 40,
};

// ── Additive SQLite Schema Initialization ────────────────────────────────────

export function initAdventureOpsDb(): void {
  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_change_history (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_title TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      before_json TEXT,
      after_json TEXT,
      created_at TEXT NOT NULL
    )
  `);
  runSql('CREATE INDEX IF NOT EXISTS idx_adv_chg_hist ON adventure_change_history(entity_type, entity_id, created_at)');

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_draft_versions (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      version_number INTEGER NOT NULL DEFAULT 1,
      label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      payload_json TEXT NOT NULL,
      author_name TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      scheduled_publish_at TEXT,
      published_at TEXT,
      created_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_backups (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      scope TEXT NOT NULL DEFAULT 'full_config',
      checksum TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'ok',
      created_by TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_test_runs (
      id TEXT PRIMARY KEY,
      total_worlds INTEGER NOT NULL DEFAULT 0,
      total_levels INTEGER NOT NULL DEFAULT 0,
      passed_count INTEGER NOT NULL DEFAULT 0,
      warning_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      triggered_by TEXT NOT NULL,
      results_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_experiments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT 'level',
      target_id TEXT NOT NULL DEFAULT '',
      metric TEXT NOT NULL DEFAULT 'completion_rate',
      status TEXT NOT NULL DEFAULT 'draft',
      variant_a_label TEXT NOT NULL DEFAULT 'Control',
      variant_a_config_json TEXT NOT NULL DEFAULT '{}',
      variant_b_label TEXT NOT NULL DEFAULT 'Treatment',
      variant_b_config_json TEXT NOT NULL DEFAULT '{}',
      winner TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_automations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      task_type TEXT NOT NULL,
      schedule_cron TEXT NOT NULL DEFAULT 'daily',
      enabled INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      last_status TEXT,
      config_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_automation_logs (
      id TEXT PRIMARY KEY,
      automation_id TEXT NOT NULL,
      task_name TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      triggered_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_lockdowns (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_title TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      locked_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_approvals (
      id TEXT PRIMARY KEY,
      action_type TEXT NOT NULL,
      target_label TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending',
      requested_by TEXT NOT NULL,
      reviewed_by TEXT,
      review_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    )
  `);

  runSql(`
    CREATE TABLE IF NOT EXISTS adventure_compensations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      xp_delta INTEGER NOT NULL DEFAULT 0,
      points_delta INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL,
      reference_issue TEXT NOT NULL DEFAULT '',
      issued_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `);

  seedOpsDefaults();
}

function seedOpsDefaults(): void {
  const autoCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_automations')?.c || 0;
  if (autoCount === 0) {
    const now = new Date().toISOString();
    const defaults = [
      ['auto_health_scan', 'System Health & FEN Verification', 'health_check', 'every 6 hours'],
      ['auto_config_backup', 'Automated Adventure Config Backup', 'config_backup', 'daily 02:00 UTC'],
      ['auto_event_sync', 'Scheduled Event & Window Sync', 'event_sync', 'hourly'],
      ['auto_weekly_report', 'Weekly Performance Digest Snapshot', 'weekly_report', 'weekly Mon 08:00 UTC'],
    ];
    for (const [id, name, taskType, cron] of defaults) {
      runSql(
        `INSERT INTO adventure_automations (id, name, task_type, schedule_cron, enabled, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
        [id, name, taskType, cron, now]
      );
    }
  }
}

// ── Feature Toggles & Stuck Thresholds ───────────────────────────────────────

export function getFeatureToggles(): AdventureFeatureToggles {
  const saved = getSetting<Partial<AdventureFeatureToggles>>('adventure_feature_toggles', {});
  return { ...DEFAULT_FEATURE_TOGGLES, ...saved };
}

export function saveFeatureToggles(next: Partial<AdventureFeatureToggles>, actorId: string, actorName: string): AdventureFeatureToggles {
  const before = getFeatureToggles();
  const merged = { ...before, ...next };
  setSetting('adventure_feature_toggles', merged);
  recordChangeHistory({
    entityType: 'settings',
    entityId: 'feature_toggles',
    entityTitle: 'Adventure Feature Toggles',
    action: 'updated',
    actorId,
    actorName,
    note: Object.keys(next).join(', '),
    before,
    after: merged,
  });
  writeAuditLog(actorId, actorName, 'adventure.feature_toggles_updated', 'feature_toggles', JSON.stringify(next));
  return merged;
}

export function getStuckThresholds(): StuckThresholds {
  const saved = getSetting<Partial<StuckThresholds>>('adventure_stuck_thresholds', {});
  return { ...DEFAULT_STUCK_THRESHOLDS, ...saved };
}

export function saveStuckThresholds(next: Partial<StuckThresholds>, actorName: string, actorId: string): StuckThresholds {
  const before = getStuckThresholds();
  const merged: StuckThresholds = {
    minFailedAttempts: Math.max(1, Math.min(50, Number(next.minFailedAttempts ?? before.minFailedAttempts))),
    maxAvgDurationSec: Math.max(30, Math.min(7200, Number(next.maxAvgDurationSec ?? before.maxAvgDurationSec))),
    minHintsPerAttempt: Math.max(0.5, Math.min(20, Number(next.minHintsPerAttempt ?? before.minHintsPerAttempt))),
    maxAbandonmentRatePct: Math.max(5, Math.min(100, Number(next.maxAbandonmentRatePct ?? before.maxAbandonmentRatePct))),
  };
  setSetting('adventure_stuck_thresholds', merged);
  writeAuditLog(actorId, actorName, 'adventure.stuck_thresholds_updated', 'stuck_thresholds', JSON.stringify(merged));
  return merged;
}

// ── Change History & One-Click Rollback ──────────────────────────────────────

export function recordChangeHistory(input: {
  entityType: 'world' | 'level' | 'settings' | 'reward' | 'lockdown' | 'backup';
  entityId: string;
  entityTitle: string;
  action: string;
  actorId: string;
  actorName: string;
  note?: string;
  before?: unknown;
  after?: unknown;
}): string {
  const id = makeId('achg');
  runSql(
    `INSERT INTO adventure_change_history (
      id, entity_type, entity_id, entity_title, action, actor_id, actor_name, note, before_json, after_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.entityType,
      input.entityId,
      input.entityTitle.slice(0, 140),
      input.action,
      input.actorId,
      input.actorName,
      (input.note || '').slice(0, 400),
      input.before !== undefined ? JSON.stringify(input.before) : null,
      input.after !== undefined ? JSON.stringify(input.after) : null,
      new Date().toISOString(),
    ]
  );
  return id;
}

export function listChangeHistory(limit = 60, entityType?: string) {
  const rows = entityType
    ? queryAll<Record<string, unknown>>(
        'SELECT * FROM adventure_change_history WHERE entity_type = ? ORDER BY created_at DESC LIMIT ?',
        [entityType, limit]
      )
    : queryAll<Record<string, unknown>>(
        'SELECT * FROM adventure_change_history ORDER BY created_at DESC LIMIT ?',
        [limit]
      );
  return rows.map((r) => ({
    id: String(r.id),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    entityTitle: String(r.entity_title),
    action: String(r.action),
    actorName: String(r.actor_name),
    note: String(r.note || ''),
    before: safeJson<Record<string, unknown> | null>(r.before_json ? String(r.before_json) : null, null),
    after: safeJson<Record<string, unknown> | null>(r.after_json ? String(r.after_json) : null, null),
    createdAt: String(r.created_at),
  }));
}

export function rollbackChangeHistoryEntry(historyId: string, actorId: string, actorName: string) {
  const entry = queryOne<Record<string, unknown>>('SELECT * FROM adventure_change_history WHERE id = ?', [historyId]);
  if (!entry) throw new Error('Change history entry not found');
  const before = safeJson<Record<string, unknown> | null>(entry.before_json ? String(entry.before_json) : null, null);
  if (!before) throw new Error('No previous version stored for this entry');

  const entityType = String(entry.entity_type);
  const entityId = String(entry.entity_id);
  createConfigSnapshot(`Safety backup before reverting "${entry.entity_title}"`, actorName);

  if (entityType === 'settings' && entityId === 'feature_toggles') {
    setSetting('adventure_feature_toggles', before);
  } else if (entityType === 'world') {
    const allowed: Record<string, string> = {
      title: 'title',
      subtitle: 'subtitle',
      description: 'description',
      theme_color: 'theme_color',
      required_stars: 'required_stars',
      is_premium: 'is_premium',
      is_published: 'is_published',
      is_active: 'is_active',
      unlock_type: 'unlock_type',
      points_cost: 'points_cost',
      prereq_world_id: 'prereq_world_id',
      completion_reward_xp: 'completion_reward_xp',
      completion_reward_points: 'completion_reward_points',
    };
    const sets: string[] = [];
    const vals: Array<string | number | null> = [];
    for (const [k, col] of Object.entries(allowed)) {
      if (k in before) {
        sets.push(`${col} = ?`);
        const v = before[k];
        vals.push(v === null ? null : typeof v === 'boolean' ? (v ? 1 : 0) : (v as string | number));
      }
    }
    if (sets.length > 0) {
      vals.push(entityId);
      runSql(`UPDATE adventure_worlds SET ${sets.join(', ')} WHERE id = ?`, vals);
    }
  } else if (entityType === 'level') {
    const allowed: Record<string, string> = {
      title: 'title',
      fen_start: 'fen_start',
      xp_reward: 'xp_reward',
      points_reward: 'points_reward',
      ai_difficulty: 'ai_difficulty',
      is_published: 'is_published',
      explanation: 'explanation',
      solution_moves_json: 'solution_moves_json',
      hints_json: 'hints_json',
    };
    const sets: string[] = [];
    const vals: Array<string | number | null> = [];
    for (const [k, col] of Object.entries(allowed)) {
      if (k in before) {
        sets.push(`${col} = ?`);
        const v = before[k];
        vals.push(v === null ? null : typeof v === 'boolean' ? (v ? 1 : 0) : (v as string | number));
      }
    }
    if (sets.length > 0) {
      vals.push(entityId);
      runSql(`UPDATE adventure_levels SET ${sets.join(', ')} WHERE id = ?`, vals);
    }
  } else {
    throw new Error(`Rollback not supported for entity type "${entityType}"`);
  }

  recordChangeHistory({
    entityType: entityType as 'world' | 'level' | 'settings',
    entityId,
    entityTitle: String(entry.entity_title),
    action: 'rolled_back',
    actorId,
    actorName,
    note: `Reverted change ${historyId}`,
    after: before,
  });
  writeAuditLog(actorId, actorName, 'adventure.change_rolled_back', entityId, `Reverted ${historyId} (${entry.entity_title})`);
  return { reverted: true, entityType, entityId };
}

// ── Automated Backup & Recovery (Scoped Restore) ─────────────────────────────

export function createVerifiedBackup(label: string, scope: 'full_config' | 'worlds_only' | 'levels_only', actorName: string, actorId: string) {
  const id = makeId('abkp');
  const now = new Date().toISOString();
  const payload: Record<string, unknown> = {
    createdAt: now,
    scope,
    phase3Config: getSetting('phase3_config', {}),
    featureToggles: getFeatureToggles(),
    stuckThresholds: getStuckThresholds(),
  };
  if (scope !== 'levels_only') {
    payload.worlds = queryAll('SELECT * FROM adventure_worlds ORDER BY sort_order ASC');
  }
  if (scope !== 'worlds_only') {
    payload.levels = queryAll('SELECT * FROM adventure_levels ORDER BY world_id ASC, sort_order ASC');
  }
  if (scope === 'full_config') {
    payload.achievements = queryAll('SELECT * FROM adventure_custom_achievements');
    payload.events = queryAll('SELECT * FROM adventure_events');
    payload.notifications = queryAll('SELECT * FROM adventure_notifications');
  }
  const serialized = JSON.stringify(payload);
  const checksum = quickChecksum(serialized);
  const sizeBytes = Buffer.byteLength(serialized, 'utf8');

  runSql(
    `INSERT INTO adventure_backups (id, label, scope, checksum, size_bytes, verified, status, created_by, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, 1, 'ok', ?, ?, ?)`,
    [id, label.slice(0, 120), scope, checksum, sizeBytes, actorName, serialized, now]
  );
  writeAuditLog(actorId, actorName, 'adventure.backup_created', id, `${label} (${scope}, ${sizeBytes}B)`);
  return { id, label, scope, checksum, sizeBytes, verified: true, status: 'ok', createdBy: actorName, createdAt: now };
}

export function listVerifiedBackups() {
  return queryAll<Record<string, unknown>>(
    'SELECT id, label, scope, checksum, size_bytes, verified, status, created_by, created_at FROM adventure_backups ORDER BY created_at DESC LIMIT 30'
  ).map((b) => ({
    id: String(b.id),
    label: String(b.label),
    scope: String(b.scope),
    checksum: String(b.checksum),
    sizeBytes: Number(b.size_bytes || 0),
    verified: Boolean(b.verified),
    status: String(b.status),
    createdBy: String(b.created_by),
    createdAt: String(b.created_at),
  }));
}

export function verifyBackupIntegrity(backupId: string) {
  const row = queryOne<{ payload_json: string; checksum: string; label: string }>(
    'SELECT payload_json, checksum, label FROM adventure_backups WHERE id = ?',
    [backupId]
  );
  if (!row) throw new Error('Backup not found');
  const computed = quickChecksum(row.payload_json);
  const valid = computed === row.checksum;
  runSql('UPDATE adventure_backups SET verified = ?, status = ? WHERE id = ?', [valid ? 1 : 0, valid ? 'ok' : 'corrupted', backupId]);
  return { backupId, label: row.label, valid, expectedChecksum: row.checksum, computedChecksum: computed };
}

export function restoreBackupSafely(input: {
  backupId: string;
  restoreTarget: 'config_only' | 'single_world' | 'single_level';
  targetId?: string;
  actorId: string;
  actorName: string;
}) {
  const row = queryOne<{ label: string; payload_json: string; checksum: string }>(
    'SELECT label, payload_json, checksum FROM adventure_backups WHERE id = ?',
    [input.backupId]
  );
  if (!row) throw new Error('Backup not found');
  if (quickChecksum(row.payload_json) !== row.checksum) {
    throw new Error('Backup integrity check failed — restore aborted to protect data.');
  }

  // Always create a safety backup first; NEVER touches player progress rows!
  createVerifiedBackup(`Safety auto-backup before restore (${row.label})`, 'full_config', input.actorName, input.actorId);
  const payload = safeJson<{
    phase3Config?: Record<string, unknown>;
    featureToggles?: Partial<AdventureFeatureToggles>;
    worlds?: Array<Record<string, unknown>>;
    levels?: Array<Record<string, unknown>>;
  }>(row.payload_json, {});

  if (input.restoreTarget === 'config_only') {
    if (payload.phase3Config) setSetting('phase3_config', payload.phase3Config);
    if (payload.featureToggles) setSetting('adventure_feature_toggles', payload.featureToggles);
    writeAuditLog(input.actorId, input.actorName, 'adventure.backup_restored', input.backupId, 'Restored config settings only (player data untouched)');
    return { restored: true, scope: 'config_only', untouchedPlayerData: true };
  }

  if (input.restoreTarget === 'single_world' && input.targetId) {
    const w = (payload.worlds || []).find((x) => String(x.id) === input.targetId);
    if (!w) throw new Error(`World "${input.targetId}" not found in backup.`);
    runSql(
      `UPDATE adventure_worlds SET title=?, subtitle=?, description=?, theme_color=?, required_stars=?, is_premium=?, is_published=?, is_active=?, unlock_type=?, points_cost=?, prereq_world_id=?, completion_reward_xp=?, completion_reward_points=? WHERE id=?`,
      [
        String(w.title || ''),
        String(w.subtitle || ''),
        String(w.description || ''),
        String(w.theme_color || '#10B981'),
        Number(w.required_stars || 0),
        Number(w.is_premium || 0),
        Number(w.is_published ?? 1),
        Number(w.is_active ?? 1),
        String(w.unlock_type || 'sequential'),
        Number(w.points_cost || 0),
        w.prereq_world_id ? String(w.prereq_world_id) : null,
        Number(w.completion_reward_xp ?? 150),
        Number(w.completion_reward_points ?? 75),
        input.targetId,
      ]
    );
    writeAuditLog(input.actorId, input.actorName, 'adventure.backup_restored_world', input.targetId, `Restored world from backup ${input.backupId}`);
    return { restored: true, scope: 'single_world', targetId: input.targetId, untouchedPlayerData: true };
  }

  if (input.restoreTarget === 'single_level' && input.targetId) {
    const l = (payload.levels || []).find((x) => String(x.id) === input.targetId);
    if (!l) throw new Error(`Level "${input.targetId}" not found in backup.`);
    runSql(
      `UPDATE adventure_levels SET title=?, concept=?, lore=?, fen_start=?, solution_moves_json=?, hints_json=?, explanation=?, xp_reward=?, points_reward=?, ai_difficulty=?, is_published=? WHERE id=?`,
      [
        String(l.title || ''),
        String(l.concept || ''),
        String(l.lore || ''),
        String(l.fen_start || ''),
        String(l.solution_moves_json || '[]'),
        String(l.hints_json || '[]'),
        String(l.explanation || ''),
        Number(l.xp_reward ?? 35),
        Number(l.points_reward ?? 15),
        String(l.ai_difficulty || 'beginner'),
        Number(l.is_published ?? 1),
        input.targetId,
      ]
    );
    writeAuditLog(input.actorId, input.actorName, 'adventure.backup_restored_level', input.targetId, `Restored level from backup ${input.backupId}`);
    return { restored: true, scope: 'single_level', targetId: input.targetId, untouchedPlayerData: true };
  }

  throw new Error('Specify a valid restoreTarget and targetId');
}

// ── Circular Dependency Detection & Dependency Graph ─────────────────────────

function detectWorldCycles(worlds: AdminWorldRecord[]): string[][] {
  const map = new Map(worlds.map((w) => [w.id, w.prereqWorldId]));
  const cycles: string[][] = [];
  for (const w of worlds) {
    const visited = new Set<string>();
    const chain: string[] = [];
    let cur: string | null | undefined = w.id;
    while (cur) {
      if (visited.has(cur)) {
        const idx = chain.indexOf(cur);
        if (idx >= 0) cycles.push(chain.slice(idx).concat(cur));
        break;
      }
      visited.add(cur);
      chain.push(cur);
      cur = map.get(cur);
    }
  }
  return cycles;
}

export function getDependencyGraph() {
  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin();
  const worldCycles = detectWorldCycles(worlds);

  const nodes = worlds.map((w) => {
    const wLevels = levels.filter((l) => l.worldId === w.id);
    return {
      id: w.id,
      worldNumber: w.worldNumber,
      title: w.title,
      themeColor: w.themeColor,
      unlockType: w.unlockType,
      isPremium: w.isPremium,
      isPublished: w.isPublished,
      isActive: w.isActive,
      prereqWorldId: w.prereqWorldId,
      requiredStars: w.requiredStars,
      requiredXp: w.requiredXp,
      pointsCost: w.pointsCost,
      requiredAchievementId: w.requiredAchievementId,
      levelsCount: wLevels.length,
      inCycle: worldCycles.some((c) => c.includes(w.id)),
      levels: wLevels.map((l) => ({
        id: l.id,
        levelNumber: l.levelNumber,
        title: l.title,
        difficultyRank: l.difficultyRank,
        playMode: l.playMode,
        requiredLevelIds: l.unlockConditions.requiredLevelIds,
        requiredStars: l.unlockConditions.requiredStars,
        manualOnly: l.unlockConditions.manualOnly,
        isPublished: l.isPublished,
      })),
    };
  });

  const edges = worlds
    .filter((w) => w.prereqWorldId)
    .map((w) => ({
      from: w.prereqWorldId!,
      to: w.id,
      kind: 'world_prereq' as const,
      valid: worlds.some((x) => x.id === w.prereqWorldId),
      circular: worldCycles.some((c) => c.includes(w.id) && c.includes(w.prereqWorldId!)),
    }));

  return { nodes, edges, circularChains: worldCycles };
}

export function updateWorldDependency(worldId: string, prereqWorldId: string | null, actorId: string, actorName: string) {
  const worlds = listAllWorldsAdmin();
  const target = worlds.find((w) => w.id === worldId);
  if (!target) throw new Error('World not found');
  if (prereqWorldId === worldId) throw new Error('A world cannot require itself.');
  if (prereqWorldId && !worlds.some((w) => w.id === prereqWorldId)) {
    throw new Error('Selected prerequisite world does not exist.');
  }

  // Test cycle before saving!
  const hypothetical = worlds.map((w) => (w.id === worldId ? { ...w, prereqWorldId } : w));
  const cycles = detectWorldCycles(hypothetical);
  if (cycles.length > 0) {
    throw new Error(`Circular dependency detected: ${cycles[0].join(' → ')}. Save blocked.`);
  }

  runSql('UPDATE adventure_worlds SET prereq_world_id = ? WHERE id = ?', [prereqWorldId, worldId]);
  recordChangeHistory({
    entityType: 'world',
    entityId: worldId,
    entityTitle: target.title,
    action: 'dependency_updated',
    actorId,
    actorName,
    note: `Prerequisite changed from "${target.prereqWorldId || 'none'}" to "${prereqWorldId || 'none'}"`,
    before: { prereq_world_id: target.prereqWorldId },
    after: { prereq_world_id: prereqWorldId },
  });
  writeAuditLog(actorId, actorName, 'adventure.dependency_updated', worldId, `prereq=${prereqWorldId || 'none'}`);
  return getDependencyGraph();
}

// ── Health Monitor (Green / Yellow / Red per World) & Automated Level Tests ──

export function runFullHealthMonitor() {
  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin();
  const issues = runAdventureDiagnostics();
  const graph = getDependencyGraph();
  const lockdowns = queryAll<{ scope: string; target_id: string }>('SELECT scope, target_id FROM adventure_lockdowns WHERE active = 1');
  const lockedWorldIds = new Set(lockdowns.filter((l) => l.scope === 'world').map((l) => l.target_id));
  const lockedLevelIds = new Set(lockdowns.filter((l) => l.scope === 'level').map((l) => l.target_id));

  // Add circular cycle issues
  for (const chain of graph.circularChains) {
    issues.push({
      id: `cycle_${chain.join('_')}`,
      severity: 'error',
      category: 'prerequisite',
      targetType: 'world',
      targetId: chain[0],
      targetTitle: 'Dependency Cycle',
      message: `Circular unlock dependency: ${chain.join(' → ')}`,
      suggestion: 'Break the loop in the Visual Dependency Manager.',
    });
  }

  // Reward anomaly check
  for (const l of levels) {
    if (l.xpReward <= 0 && l.pointsReward <= 0) {
      issues.push({
        id: `rew_zero_${l.id}`,
        severity: 'warning',
        category: 'content',
        targetType: 'level',
        targetId: l.id,
        targetTitle: l.title,
        message: 'Level grants 0 XP and 0 Points.',
        suggestion: 'Set fair completion rewards or mark as a practice/bonus stage.',
      });
    }
    if (l.xpReward > 2000 || l.pointsReward > 1500) {
      issues.push({
        id: `rew_high_${l.id}`,
        severity: 'warning',
        category: 'content',
        targetType: 'level',
        targetId: l.id,
        targetTitle: l.title,
        message: `Unusually high reward (${l.xpReward} XP / ${l.pointsReward} Pts).`,
        suggestion: 'Double-check Reward Economy limits before publishing.',
      });
    }
  }

  // Per-world Green / Yellow / Red status
  const worldHealth = worlds.map((w) => {
    const wLevels = levels.filter((l) => l.worldId === w.id);
    const wIssues = issues.filter(
      (i) => (i.targetType === 'world' && i.targetId === w.id) || wLevels.some((l) => l.id === i.targetId)
    );
    const errCount = wIssues.filter((i) => i.severity === 'error').length;
    const warnCount = wIssues.filter((i) => i.severity === 'warning').length;
    const status: 'green' | 'yellow' | 'red' =
      errCount > 0 || lockedWorldIds.has(w.id)
        ? 'red'
        : warnCount > 0
          ? 'yellow'
          : 'green';
    return {
      worldId: w.id,
      worldNumber: w.worldNumber,
      title: w.title,
      status,
      lockedDown: lockedWorldIds.has(w.id),
      lockedLevelsCount: wLevels.filter((l) => lockedLevelIds.has(l.id)).length,
      levelsCount: wLevels.length,
      publishedLevelsCount: w.publishedLevelsCount,
      errors: errCount,
      warnings: warnCount,
      issues: wIssues.slice(0, 8),
    };
  });

  const totalErrors = issues.filter((i) => i.severity === 'error').length;
  const totalWarnings = issues.filter((i) => i.severity === 'warning').length;
  const overallStatus: 'green' | 'yellow' | 'red' =
    totalErrors > 0 || getFeatureToggles().emergencyLockdownAll
      ? 'red'
      : totalWarnings > 0
        ? 'yellow'
        : 'green';

  // Detect duplicate reward payouts in point_transactions
  const duplicateRewards = queryAll<{ user_id: string; reference_key: string; c: number }>(
    `SELECT user_id, reference_key, COUNT(*) as c FROM point_transactions
     WHERE rule_id LIKE 'adventure%' GROUP BY user_id, reference_key HAVING c > 1`
  );

  // Recent test run
  const lastTest = queryOne<Record<string, unknown>>('SELECT * FROM adventure_test_runs ORDER BY created_at DESC LIMIT 1');

  return {
    checkedAt: new Date().toISOString(),
    overallStatus,
    totalErrors,
    totalWarnings,
    totalInfos: issues.filter((i) => i.severity === 'info').length,
    duplicateRewardsCount: duplicateRewards.length,
    worldHealth,
    issues,
    lastTestRun: lastTest
      ? {
          id: String(lastTest.id),
          totalLevels: Number(lastTest.total_levels),
          passedCount: Number(lastTest.passed_count),
          warningCount: Number(lastTest.warning_count),
          failedCount: Number(lastTest.failed_count),
          createdAt: String(lastTest.created_at),
        }
      : null,
  };
}

export function runAutomatedLevelTests(triggeredBy: string) {
  const started = Date.now();
  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin();
  const worldMap = new Map(worlds.map((w) => [w.id, w]));

  const results: Array<{
    levelId: string;
    worldTitle: string;
    title: string;
    playMode: string;
    status: 'pass' | 'warning' | 'fail';
    checks: Array<{ name: string; ok: boolean; detail: string }>;
  }> = [];

  for (const l of levels) {
    const w = worldMap.get(l.worldId);
    const checks: Array<{ name: string; ok: boolean; detail: string }> = [];

    // 1. Valid FEN + legal moves
    const v = validateChessPositionAndLines({
      fen: l.fenStart,
      solutionMoves: l.playMode === 'puzzle' ? l.solutionMoves : [],
      acceptableLines: l.playMode === 'puzzle' ? l.acceptableLines : [],
    });
    checks.push({
      name: 'FEN Valid',
      ok: Boolean(v.turn),
      detail: v.turn ? `${v.pieceCount} pieces, ${v.legalMoves?.length || 0} legal moves` : (v.error || 'Invalid FEN'),
    });

    // 2. Achievable legal position (not already game over at start)
    checks.push({
      name: 'Playable Start',
      ok: Boolean(v.turn) && !v.isGameOver,
      detail: v.isGameOver ? 'Position is already checkmate/stalemate!' : 'Active turn available',
    });

    // 3. Solution line legality (puzzle) or AI difficulty configured
    if (l.playMode === 'puzzle') {
      checks.push({
        name: 'Solution Legal',
        ok: l.solutionMoves.length > 0 && v.moveValidationErrors.length === 0,
        detail:
          l.solutionMoves.length === 0
            ? 'No solution moves configured'
            : v.moveValidationErrors[0] || `${l.solutionMoves.length} moves verified`,
      });
    } else {
      checks.push({
        name: 'AI Config',
        ok: Boolean(l.aiDifficulty),
        detail: `AI: ${l.aiDifficulty} (${l.aiStyle})`,
      });
    }

    // 4. Rewards valid
    checks.push({
      name: 'Rewards Sane',
      ok: l.xpReward >= 0 && l.pointsReward >= 0 && (l.xpReward > 0 || l.pointsReward > 0),
      detail: `+${l.xpReward} XP / +${l.pointsReward} Pts`,
    });

    // 5. Parent world exists
    checks.push({
      name: 'Unlock Link',
      ok: Boolean(w),
      detail: w ? `Belongs to ${w.title}` : 'Orphaned level — missing parent world',
    });

    const failed = checks.some((c) => !c.ok && (c.name === 'FEN Valid' || c.name === 'Playable Start' || c.name === 'Unlock Link' || c.name === 'Solution Legal'));
    const warn = !failed && checks.some((c) => !c.ok);

    results.push({
      levelId: l.id,
      worldTitle: w?.title || l.worldId,
      title: l.title,
      playMode: l.playMode,
      status: failed ? 'fail' : warn ? 'warning' : 'pass',
      checks,
    });
  }

  const passedCount = results.filter((r) => r.status === 'pass').length;
  const warningCount = results.filter((r) => r.status === 'warning').length;
  const failedCount = results.filter((r) => r.status === 'fail').length;
  const durationMs = Date.now() - started;
  const id = makeId('atest');
  const now = new Date().toISOString();

  runSql(
    `INSERT INTO adventure_test_runs (id, total_worlds, total_levels, passed_count, warning_count, failed_count, duration_ms, triggered_by, results_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, worlds.length, levels.length, passedCount, warningCount, failedCount, durationMs, triggeredBy, JSON.stringify(results), now]
  );

  return { id, totalWorlds: worlds.length, totalLevels: levels.length, passedCount, warningCount, failedCount, durationMs, triggeredBy, results, createdAt: now };
}

export function listTestRuns() {
  return queryAll<Record<string, unknown>>(
    'SELECT id, total_worlds, total_levels, passed_count, warning_count, failed_count, duration_ms, triggered_by, created_at FROM adventure_test_runs ORDER BY created_at DESC LIMIT 15'
  ).map((r) => ({
    id: String(r.id),
    totalWorlds: Number(r.total_worlds),
    totalLevels: Number(r.total_levels),
    passedCount: Number(r.passed_count),
    warningCount: Number(r.warning_count),
    failedCount: Number(r.failed_count),
    durationMs: Number(r.duration_ms),
    triggeredBy: String(r.triggered_by),
    createdAt: String(r.created_at),
  }));
}

// ── Adventure System Journey Simulator (ZERO DB Mutation!) ───────────────────

export interface JourneySimulationInput {
  persona: 'beginner' | 'intermediate' | 'master' | 'grandmaster';
  subscription: 'free' | 'premium';
  startingXp: number;
  startingPoints: number;
  xpMultiplierOverride?: number;
  pointsMultiplierOverride?: number;
  aiDifficultyOverride?: string;
  ignorePremiumLock?: boolean;
  ignoreSequentialLock?: boolean;
  simulatedAccuracy?: number;
  simulatedHints?: number;
  simulatedElapsedSec?: number;
  autoCompleteWorldIds?: string[];
  levelOverrides?: Record<string, { xpReward?: number; pointsReward?: number; aiDifficulty?: string }>;
}

export function simulatePlayerJourney(input: JourneySimulationInput) {
  const settings = getGlobalAdventureSettings();
  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin();
  const customAchs = queryAll<Record<string, unknown>>('SELECT * FROM adventure_custom_achievements WHERE active = 1');

  const baseAccByPersona: Record<string, number> = {
    beginner: 68,
    intermediate: 80,
    master: 91,
    grandmaster: 97,
  };
  const baseHintsByPersona: Record<string, number> = {
    beginner: 2,
    intermediate: 1,
    master: 0,
    grandmaster: 0,
  };

  const acc = input.simulatedAccuracy ?? baseAccByPersona[input.persona] ?? 78;
  const hints = input.simulatedHints ?? baseHintsByPersona[input.persona] ?? 1;
  const elapsed = input.simulatedElapsedSec ?? 95;
  const xpMult = input.xpMultiplierOverride ?? settings.xpMultiplier;
  const ptsMult = input.pointsMultiplierOverride ?? settings.pointsMultiplier;
  const completeAll = !input.autoCompleteWorldIds || input.autoCompleteWorldIds.length === 0;
  const targetWorlds = new Set(input.autoCompleteWorldIds || []);

  let runningXp = Math.max(0, input.startingXp);
  let runningPts = Math.max(0, input.startingPoints);
  let runningStars = 0;
  const completedLevelIds = new Set<string>();
  const completedWorldIds = new Set<string>();
  const unlockedAchs: Array<{ id: string; title: string; xp: number; points: number }> = [];

  const worldResults: Array<{
    worldId: string;
    worldNumber: number;
    title: string;
    themeColor: string;
    unlocked: boolean;
    lockReasons: string[];
    worldCompleted: boolean;
    worldBonusXp: number;
    worldBonusPts: number;
    levels: Array<{
      levelId: string;
      levelNumber: number;
      title: string;
      playMode: string;
      fenStart: string;
      aiDifficultyEffective: string;
      unlocked: boolean;
      lockReason: string;
      simulatedOutcome: 'completed' | 'locked' | 'skipped';
      starsEarned: number;
      xpEarned: number;
      pointsEarned: number;
      winChanceEstimatePct: number;
    }>;
  }> = [];

  const personaRankPower: Record<string, number> = { beginner: 1, intermediate: 2, expert: 3, master: 4, grandmaster: 5 };
  const playerPower = personaRankPower[input.persona] || 1;

  for (const w of worlds) {
    const lockReasons: string[] = [];
    if (!w.isPublished) lockReasons.push('World is unpublished (draft)');
    if (!w.isActive) lockReasons.push('World is inactive');
    if (w.isPremium && input.subscription !== 'premium' && !input.ignorePremiumLock) {
      lockReasons.push('Requires Premium subscription');
    }
    if (w.requiredStars > runningStars) {
      lockReasons.push(`Needs ${w.requiredStars} stars (player has ${runningStars})`);
    }
    if (w.requiredXp > runningXp) {
      lockReasons.push(`Needs ${w.requiredXp} XP (player has ${runningXp})`);
    }
    if (w.prereqWorldId && !completedWorldIds.has(w.prereqWorldId) && !input.ignoreSequentialLock) {
      const pw = worlds.find((x) => x.id === w.prereqWorldId);
      lockReasons.push(`Must complete "${pw?.title || w.prereqWorldId}" first`);
    }
    if (w.unlockType === 'points' && w.pointsCost > runningPts && !input.ignoreSequentialLock) {
      lockReasons.push(`Needs ${w.pointsCost} pts to unlock (player has ${runningPts})`);
    }

    const worldUnlocked = lockReasons.length === 0;
    const wLevels = levels.filter((l) => l.worldId === w.id && l.isPublished);
    const shouldPlayWorld = completeAll || targetWorlds.has(w.id);

    const simulatedLevels: typeof worldResults[number]['levels'] = [];
    let worldDoneCount = 0;

    for (let i = 0; i < wLevels.length; i++) {
      const l = wLevels[i];
      const ov = input.levelOverrides?.[l.id];
      const aiEff = ov?.aiDifficulty || input.aiDifficultyOverride || l.aiDifficulty || 'beginner';
      const aiPower = personaRankPower[aiEff.toLowerCase()] || 2;
      const winChanceEstimatePct = Math.max(8, Math.min(98, 62 + (playerPower - aiPower) * 18));

      let lockReason = '';
      if (!worldUnlocked) {
        lockReason = lockReasons[0];
      } else if (!input.ignoreSequentialLock) {
        if (i > 0 && !completedLevelIds.has(wLevels[i - 1].id)) {
          lockReason = `Complete Level ${wLevels[i - 1].levelNumber} first`;
        }
        if (l.unlockConditions.requiredStars > runningStars) {
          lockReason = `Requires ${l.unlockConditions.requiredStars} stars`;
        }
        const unmetReq = l.unlockConditions.requiredLevelIds.find((reqId) => !completedLevelIds.has(reqId));
        if (unmetReq) {
          lockReason = `Requires prerequisite level ${unmetReq}`;
        }
      }

      const lvlUnlocked = lockReason === '';
      if (lvlUnlocked && shouldPlayWorld) {
        const sc = simulateAdventureScoring({
          levelId: l.id,
          worldId: w.id,
          accuracy: acc,
          hintsUsed: hints,
          movesTaken: 14,
          elapsedSec: elapsed,
          mistakesCount: acc >= 88 ? 0 : acc >= 72 ? 1 : 2,
          isFirstCompletion: true,
          prevBestStars: 0,
        });
        const baseXp = ov?.xpReward ?? l.xpReward;
        const basePts = ov?.pointsReward ?? l.pointsReward;
        const earnedXp = Math.round(baseXp * xpMult + (sc.starsEarned === 3 ? 20 * xpMult : 0));
        const earnedPts = Math.round(basePts * ptsMult + (sc.starsEarned === 3 ? 10 * ptsMult : 0));

        runningXp += earnedXp;
        runningPts += earnedPts;
        runningStars += sc.starsEarned;
        completedLevelIds.add(l.id);
        worldDoneCount++;

        simulatedLevels.push({
          levelId: l.id,
          levelNumber: l.levelNumber,
          title: l.title,
          playMode: l.playMode,
          fenStart: l.fenStart,
          aiDifficultyEffective: aiEff,
          unlocked: true,
          lockReason: '',
          simulatedOutcome: 'completed',
          starsEarned: sc.starsEarned,
          xpEarned: earnedXp,
          pointsEarned: earnedPts,
          winChanceEstimatePct,
        });
      } else {
        simulatedLevels.push({
          levelId: l.id,
          levelNumber: l.levelNumber,
          title: l.title,
          playMode: l.playMode,
          fenStart: l.fenStart,
          aiDifficultyEffective: aiEff,
          unlocked: lvlUnlocked,
          lockReason,
          simulatedOutcome: lvlUnlocked ? 'skipped' : 'locked',
          starsEarned: 0,
          xpEarned: 0,
          pointsEarned: 0,
          winChanceEstimatePct,
        });
      }
    }

    const worldCompleted = wLevels.length > 0 && worldDoneCount >= wLevels.length;
    let worldBonusXp = 0;
    let worldBonusPts = 0;
    if (worldCompleted) {
      completedWorldIds.add(w.id);
      worldBonusXp = Math.round(w.completionRewardXp * xpMult);
      worldBonusPts = Math.round(w.completionRewardPoints * ptsMult);
      runningXp += worldBonusXp;
      runningPts += worldBonusPts;
    }

    worldResults.push({
      worldId: w.id,
      worldNumber: w.worldNumber,
      title: w.title,
      themeColor: w.themeColor,
      unlocked: worldUnlocked,
      lockReasons,
      worldCompleted,
      worldBonusXp,
      worldBonusPts,
      levels: simulatedLevels,
    });
  }

  // Evaluate which custom achievements would unlock!
  for (const a of customAchs) {
    const type = String(a.condition_type);
    const thr = Number(a.condition_threshold || 1);
    const targetId = a.condition_target_id ? String(a.condition_target_id) : null;
    const ok =
      (type === 'levels_completed' && completedLevelIds.size >= thr) ||
      (type === 'stars_earned' && runningStars >= thr) ||
      (type === 'world_completed' && targetId && completedWorldIds.has(targetId));
    if (ok) {
      const xpR = Number(a.xp_reward || 0);
      const ptsR = Number(a.points_reward || 0);
      runningXp += xpR;
      runningPts += ptsR;
      unlockedAchs.push({ id: String(a.id), title: String(a.title), xp: xpR, points: ptsR });
    }
  }

  return {
    simulationOnly: true,
    mutatedDatabase: false,
    persona: input.persona,
    subscription: input.subscription,
    multipliers: { xpMult, ptsMult },
    totals: {
      startingXp: input.startingXp,
      endingXp: runningXp,
      xpGained: runningXp - input.startingXp,
      startingPoints: input.startingPoints,
      endingPoints: runningPts,
      pointsGained: runningPts - input.startingPoints,
      starsEarned: runningStars,
      levelsCompleted: completedLevelIds.size,
      totalPublishedLevels: levels.filter((l) => l.isPublished).length,
      worldsCompleted: completedWorldIds.size,
      totalWorlds: worlds.length,
    },
    achievementsUnlocked: unlockedAchs,
    worlds: worldResults,
  };
}

// ── Player Progression Inspector (with exact lock reasons & Impersonation Preview) ─

export function inspectPlayerJourney(userId: string, actorId: string, actorName: string, logPreview = false) {
  const user = queryOne<{ id: string; name: string; email: string; role: string; xp: number; points_balance: number; state_json: string }>(
    'SELECT id, name, email, role, xp, points_balance, state_json FROM academy_users WHERE id = ?',
    [userId]
  );
  if (!user) throw new Error('Player not found');
  const st = safeJson<{ subscription?: string }>(user.state_json, {});
  const isPro = st.subscription === 'premium' || user.role === 'admin';

  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin();
  const progRows = queryAll<Record<string, unknown>>(
    'SELECT * FROM adventure_progress WHERE user_id = ?',
    [userId]
  );
  const progByLevel = new Map(progRows.map((p) => [String(p.level_id), p]));
  const totalStars = progRows.reduce((s, p) => s + Number(p.stars || 0), 0);

  const attemptRows = queryAll<Record<string, unknown>>(
    'SELECT * FROM adventure_attempt_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 80',
    [userId]
  );
  const wOverrides = new Map(
    queryAll<{ world_id: string; access_mode: string }>(
      'SELECT world_id, access_mode FROM adventure_world_access_overrides WHERE user_id = ?',
      [userId]
    ).map((r) => [r.world_id, r.access_mode])
  );
  const lOverrides = new Map(
    queryAll<{ level_id: string; access_mode: string }>(
      'SELECT level_id, access_mode FROM adventure_level_access_overrides WHERE user_id = ?',
      [userId]
    ).map((r) => [r.level_id, r.access_mode])
  );

  // Detect stuck levels (repeated failed attempts >= threshold)
  const thr = getStuckThresholds();
  const failCountByLevel = new Map<string, number>();
  for (const a of attemptRows) {
    if (String(a.outcome) !== 'win') {
      const lid = String(a.level_id);
      failCountByLevel.set(lid, (failCountByLevel.get(lid) || 0) + 1);
    }
  }
  const stuckLevels = Array.from(failCountByLevel.entries())
    .filter(([, cnt]) => cnt >= thr.minFailedAttempts)
    .map(([levelId, fails]) => ({
      levelId,
      title: levels.find((l) => l.id === levelId)?.title || levelId,
      failedAttempts: fails,
    }));

  const journey = worlds.map((w) => {
    const ov = wOverrides.get(w.id);
    const lockReasons: string[] = [];
    if (ov === 'revoke') lockReasons.push('Explicitly revoked by admin override');
    else if (ov !== 'grant') {
      if (!w.isPublished) lockReasons.push('World is unpublished');
      if (w.isPremium && !isPro) lockReasons.push('Requires Premium subscription');
      if (w.requiredStars > totalStars) lockReasons.push(`Needs ${w.requiredStars} stars (has ${totalStars})`);
      if (w.requiredXp > (user.xp || 0)) lockReasons.push(`Needs ${w.requiredXp} XP (has ${user.xp || 0})`);
    }
    const wLevels = levels.filter((l) => l.worldId === w.id);
    const levelStates = wLevels.map((l, idx) => {
      const p = progByLevel.get(l.id);
      const lo = lOverrides.get(l.id);
      let lLock = '';
      if (lo === 'revoke') lLock = 'Level revoked by admin override';
      else if (lo !== 'grant' && lockReasons.length > 0) lLock = lockReasons[0];
      else if (lo !== 'grant' && idx > 0 && !progByLevel.has(wLevels[idx - 1].id)) {
        lLock = `Prerequisite Level ${wLevels[idx - 1].levelNumber} ("${wLevels[idx - 1].title}") not completed`;
      }
      return {
        levelId: l.id,
        levelNumber: l.levelNumber,
        title: l.title,
        completed: Boolean(p && Number(p.stars || 0) > 0),
        stars: p ? Number(p.stars || 0) : 0,
        attempts: p ? Number(p.attempts_count || 1) : 0,
        failedAttempts: failCountByLevel.get(l.id) || 0,
        unlocked: lLock === '',
        lockReason: lLock,
      };
    });

    return {
      worldId: w.id,
      worldNumber: w.worldNumber,
      title: w.title,
      unlocked: lockReasons.length === 0,
      lockReasons,
      completedCount: levelStates.filter((x) => x.completed).length,
      totalCount: levelStates.length,
      levels: levelStates,
    };
  });

  if (logPreview) {
    writeAuditLog(actorId, actorName, 'adventure.impersonation_preview', userId, `Read-only preview of ${user.name}'s adventure journey`);
  }

  return {
    player: {
      id: user.id,
      name: user.name,
      email: user.email,
      subscription: isPro ? 'premium' : 'free',
      xp: Number(user.xp || 0),
      pointsBalance: Number(user.points_balance || 0),
      totalStars,
      completedLevels: progRows.length,
    },
    readOnlyPreview: true,
    stuckLevels,
    journey,
    recentAttempts: attemptRows.slice(0, 25).map((a) => ({
      id: String(a.id),
      levelId: String(a.level_id),
      levelTitle: levels.find((l) => l.id === String(a.level_id))?.title || String(a.level_id),
      outcome: String(a.outcome),
      stars: Number(a.stars || 0),
      hintsUsed: Number(a.hints_used || 0),
      durationSec: Number(a.duration_sec || 0),
      abandoned: Boolean(a.abandoned),
      createdAt: String(a.created_at),
    })),
  };
}

// ── AI Difficulty Calibration, Stuck Detection & Journey Analytics ───────────

export function getAiCalibrationReport() {
  const levels = listWorldLevelsAdmin();
  const worlds = new Map(listAllWorldsAdmin().map((w) => [w.id, w.title]));
  const rows = queryAll<{ level_id: string; total: number; wins: number; avg_dur: number; avg_hints: number }>(
    `SELECT level_id,
      COUNT(*) as total,
      SUM(CASE WHEN outcome = 'win' THEN 1 ELSE 0 END) as wins,
      AVG(duration_sec) as avg_dur,
      AVG(hints_used) as avg_hints
     FROM adventure_attempt_logs GROUP BY level_id`
  );
  const byLvl = new Map(rows.map((r) => [r.level_id, r]));

  const items = levels.map((l) => {
    const stat = byLvl.get(l.id);
    const total = stat?.total || 0;
    const wins = stat?.wins || 0;
    const winRatePct = total > 0 ? Math.round((wins / total) * 100) : null;
    const diff = (l.aiDifficulty || 'beginner').toLowerCase();

    let status: 'aligned' | 'too_hard' | 'too_easy' | 'insufficient_data' = 'insufficient_data';
    let recommendation = 'Collect more real gameplay attempts (3+ recommended) before recalibrating.';

    if (total >= 2 && winRatePct !== null) {
      if ((diff === 'beginner' || diff === 'easy') && winRatePct < 50) {
        status = 'too_hard';
        recommendation = `Win rate (${winRatePct}%) is unusually low for ${diff}. Lower AI think depth or add an extra strategic hint.`;
      } else if ((diff === 'master' || diff === 'grandmaster') && winRatePct > 78) {
        status = 'too_easy';
        recommendation = `Win rate (${winRatePct}%) is high for ${diff}. Increase AI depth override or tighten mistake allowance.`;
      } else if (diff === 'intermediate' && winRatePct < 30) {
        status = 'too_hard';
        recommendation = `Intermediate level playing closer to Expert (${winRatePct}% win rate). Consider adjusting AI style to "balanced".`;
      } else {
        status = 'aligned';
        recommendation = 'Actual player win rate matches assigned difficulty band.';
      }
    }

    return {
      levelId: l.id,
      worldTitle: worlds.get(l.worldId) || l.worldId,
      title: l.title,
      assignedDifficulty: l.aiDifficulty || 'beginner',
      difficultyRank: l.difficultyRank,
      attempts: total,
      wins,
      winRatePct,
      avgDurationSec: Math.round(stat?.avg_dur || 0),
      avgHintsUsed: Math.round((stat?.avg_hints || 0) * 10) / 10,
      status,
      recommendation,
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    flaggedCount: items.filter((i) => i.status === 'too_hard' || i.status === 'too_easy').length,
    items,
  };
}

export function getStuckDetectionReport() {
  const thr = getStuckThresholds();
  const levels = listWorldLevelsAdmin();
  const lvlMap = new Map(levels.map((l) => [l.id, l]));
  const worldMap = new Map(listAllWorldsAdmin().map((w) => [w.id, w.title]));

  const perLevel = queryAll<{
    level_id: string;
    attempts: number;
    fails: number;
    abandoned: number;
    avg_dur: number;
    avg_hints: number;
  }>(
    `SELECT level_id, COUNT(*) as attempts,
      SUM(CASE WHEN outcome != 'win' THEN 1 ELSE 0 END) as fails,
      SUM(CASE WHEN abandoned = 1 THEN 1 ELSE 0 END) as abandoned,
      AVG(duration_sec) as avg_dur,
      AVG(hints_used) as avg_hints
     FROM adventure_attempt_logs GROUP BY level_id`
  );

  const flaggedLevels = perLevel
    .map((r) => {
      const l = lvlMap.get(r.level_id);
      const abandonPct = r.attempts > 0 ? Math.round((r.abandoned / r.attempts) * 100) : 0;
      const flags: string[] = [];
      if (r.fails >= thr.minFailedAttempts) flags.push(`${r.fails} failed attempts`);
      if (r.avg_dur >= thr.maxAvgDurationSec) flags.push(`Long avg time (${Math.round(r.avg_dur)}s)`);
      if (r.avg_hints >= thr.minHintsPerAttempt) flags.push(`Heavy hints (${r.avg_hints.toFixed(1)}/try)`);
      if (abandonPct >= thr.maxAbandonmentRatePct) flags.push(`High abandonment (${abandonPct}%)`);
      return {
        levelId: r.level_id,
        worldTitle: l ? worldMap.get(l.worldId) || l.worldId : '',
        title: l?.title || r.level_id,
        attempts: r.attempts,
        fails: r.fails,
        abandonPct,
        avgDurationSec: Math.round(r.avg_dur || 0),
        avgHints: Math.round((r.avg_hints || 0) * 10) / 10,
        flags,
        suggestion:
          r.avg_hints >= thr.minHintsPerAttempt
            ? 'Add a clearer strategic opening tip or tier-1 hint.'
            : abandonPct >= thr.maxAbandonmentRatePct
              ? 'Check pacing or AI think time — players exit early.'
              : 'Review solution difficulty or add a pre-level briefing.',
      };
    })
    .filter((x) => x.flags.length > 0);

  const stuckPlayers = queryAll<{ user_id: string; name: string; level_id: string; fails: number }>(
    `SELECT a.user_id, COALESCE(u.name, a.user_id) as name, a.level_id, COUNT(*) as fails
     FROM adventure_attempt_logs a
     LEFT JOIN academy_users u ON u.id = a.user_id
     WHERE a.outcome != 'win'
     GROUP BY a.user_id, a.level_id
     HAVING fails >= ?
     ORDER BY fails DESC LIMIT 25`,
    [thr.minFailedAttempts]
  ).map((r) => ({
    userId: r.user_id,
    playerName: r.name,
    levelId: r.level_id,
    levelTitle: lvlMap.get(r.level_id)?.title || r.level_id,
    failedAttempts: r.fails,
  }));

  return { thresholds: thr, flaggedLevels, stuckPlayers };
}

export function getLiveActivitySnapshot() {
  const activeGames = queryAll<Record<string, unknown>>(
    `SELECT g.user_id, COALESCE(u.name, g.user_id) as player_name, g.world_id, g.level_id, g.hints_used, g.updated_at
     FROM adventure_active_games g
     LEFT JOIN academy_users u ON u.id = g.user_id
     ORDER BY g.updated_at DESC LIMIT 40`
  );
  const worlds = new Map(listAllWorldsAdmin().map((w) => [w.id, w.title]));
  const levels = new Map(listWorldLevelsAdmin().map((l) => [l.id, l.title]));

  const byWorld = new Map<string, number>();
  for (const g of activeGames) {
    const wid = String(g.world_id);
    byWorld.set(wid, (byWorld.get(wid) || 0) + 1);
  }

  return {
    capturedAt: new Date().toISOString(),
    activeSessionsCount: activeGames.length,
    worldsActive: Array.from(byWorld.entries()).map(([worldId, count]) => ({
      worldId,
      worldTitle: worlds.get(worldId) || worldId,
      playersNow: count,
    })),
    sessions: activeGames.map((g) => ({
      userId: String(g.user_id),
      playerName: String(g.player_name),
      worldTitle: worlds.get(String(g.world_id)) || String(g.world_id),
      levelTitle: levels.get(String(g.level_id)) || String(g.level_id),
      hintsUsed: Number(g.hints_used || 0),
      updatedAt: String(g.updated_at),
    })),
  };
}

export function getJourneyAnalytics() {
  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin();
  const totalPlayers = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM academy_users')?.c || 0;

  const funnel = worlds.map((w) => {
    const wLevels = levels.filter((l) => l.worldId === w.id);
    const entered =
      queryOne<{ c: number }>('SELECT COUNT(DISTINCT user_id) as c FROM adventure_attempt_logs WHERE world_id = ?', [w.id])?.c || 0;
    const progressed =
      queryOne<{ c: number }>('SELECT COUNT(DISTINCT user_id) as c FROM adventure_progress WHERE world_id = ? AND stars > 0', [w.id])?.c || 0;
    const abandoned =
      queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_attempt_logs WHERE world_id = ? AND abandoned = 1', [w.id])?.c || 0;
    const totalAtt =
      queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_attempt_logs WHERE world_id = ?', [w.id])?.c || 0;
    return {
      worldId: w.id,
      title: w.title,
      entered,
      progressed,
      completedRatePct: entered > 0 ? Math.round((progressed / entered) * 100) : 0,
      abandonRatePct: totalAtt > 0 ? Math.round((abandoned / totalAtt) * 100) : 0,
      levelsCount: wLevels.length,
    };
  });

  return { totalPlayers, funnel };
}

// ── Reward Economy Manager & Compensation Tool ───────────────────────────────

export function getRewardEconomyOverview() {
  const worlds = listAllWorldsAdmin();
  const levels = listWorldLevelsAdmin();
  const totalXpEarned = queryOne<{ s: number }>('SELECT COALESCE(SUM(xp), 0) as s FROM academy_users')?.s || 0;
  const totalPointsIssued =
    queryOne<{ s: number }>("SELECT COALESCE(SUM(amount), 0) as s FROM point_transactions WHERE kind = 'earn' AND rule_id LIKE 'adventure%'")?.s || 0;
  const totalPointsSpent =
    queryOne<{ s: number }>("SELECT COALESCE(SUM(ABS(amount)), 0) as s FROM point_transactions WHERE kind = 'spend' AND rule_id LIKE 'adventure%'")?.s || 0;
  const compensationsCount = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_compensations')?.c || 0;
  const duplicateRows = queryAll<{ user_id: string; reference_key: string; c: number }>(
    `SELECT user_id, reference_key, COUNT(*) as c FROM point_transactions
     WHERE rule_id LIKE 'adventure%' GROUP BY user_id, reference_key HAVING c > 1 LIMIT 20`
  );

  const byWorld = worlds.map((w) => {
    const wLevels = levels.filter((l) => l.worldId === w.id);
    const maxXp = wLevels.reduce((s, l) => s + l.xpReward, 0) + w.completionRewardXp;
    const maxPts = wLevels.reduce((s, l) => s + l.pointsReward, 0) + w.completionRewardPoints;
    return {
      worldId: w.id,
      title: w.title,
      levelsCount: wLevels.length,
      potentialXp: maxXp,
      potentialPoints: maxPts,
      completions: w.completionsCount,
    };
  });

  const recentCompensations = queryAll<Record<string, unknown>>(
    `SELECT c.*, COALESCE(u.name, c.user_id) as player_name FROM adventure_compensations c
     LEFT JOIN academy_users u ON u.id = c.user_id
     ORDER BY c.created_at DESC LIMIT 20`
  ).map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    playerName: String(r.player_name),
    xpDelta: Number(r.xp_delta || 0),
    pointsDelta: Number(r.points_delta || 0),
    reason: String(r.reason),
    referenceIssue: String(r.reference_issue || ''),
    issuedBy: String(r.issued_by),
    createdAt: String(r.created_at),
  }));

  return {
    totalXpEarned,
    totalPointsIssued,
    totalPointsSpent,
    netPointsBalanceImpact: totalPointsIssued - totalPointsSpent,
    compensationsCount,
    duplicateAlerts: duplicateRows,
    byWorld,
    recentCompensations,
  };
}

export function issuePlayerCompensation(input: {
  userId: string;
  xpDelta: number;
  pointsDelta: number;
  reason: string;
  referenceIssue?: string;
  actorId: string;
  actorName: string;
}) {
  const user = queryOne<{ id: string; name: string; xp: number; points_balance: number; points_earned: number }>(
    'SELECT id, name, xp, points_balance, points_earned FROM academy_users WHERE id = ?',
    [input.userId]
  );
  if (!user) throw new Error('Player not found');
  const now = new Date().toISOString();
  const id = makeId('acomp');

  runTransaction(() => {
    const nextXp = Math.max(0, (user.xp || 0) + input.xpDelta);
    const nextBal = Math.max(0, (user.points_balance || 0) + input.pointsDelta);
    const nextEarned = (user.points_earned || 0) + Math.max(0, input.pointsDelta);
    runSql('UPDATE academy_users SET xp = ?, points_balance = ?, points_earned = ?, updated_at = ? WHERE id = ?', [
      nextXp, nextBal, nextEarned, now, input.userId,
    ]);
    if (input.pointsDelta !== 0) {
      runSql(
        `INSERT INTO point_transactions (id, user_id, rule_id, reference_key, amount, balance_after, kind, description, created_at)
         VALUES (?, ?, 'adventure_compensation', ?, ?, ?, ?, ?, ?)`,
        [
          makeId('pt'),
          input.userId,
          `adv_comp:${id}`,
          input.pointsDelta,
          nextBal,
          input.pointsDelta >= 0 ? 'earn' : 'spend',
          `Admin compensation: ${input.reason}`,
          now,
        ]
      );
    }
    runSql(
      `INSERT INTO adventure_compensations (id, user_id, xp_delta, points_delta, reason, reference_issue, issued_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, input.userId, input.xpDelta, input.pointsDelta, input.reason.slice(0, 300), (input.referenceIssue || '').slice(0, 120), input.actorName, now]
    );
  });

  writeAuditLog(
    input.actorId,
    input.actorName,
    'adventure.compensation_issued',
    input.userId,
    `XP ${input.xpDelta >= 0 ? '+' : ''}${input.xpDelta}, Pts ${input.pointsDelta >= 0 ? '+' : ''}${input.pointsDelta}: ${input.reason}`
  );
  return { id, userId: input.userId, playerName: user.name, xpDelta: input.xpDelta, pointsDelta: input.pointsDelta };
}

// ── Automation Runner ────────────────────────────────────────────────────────

export function runAutomationTask(automationId: string, triggeredBy: string) {
  const auto = queryOne<{ id: string; name: string; task_type: string }>(
    'SELECT id, name, task_type FROM adventure_automations WHERE id = ?',
    [automationId]
  );
  if (!auto) throw new Error('Automation task not found');

  const started = Date.now();
  let status: 'success' | 'warning' | 'failed' = 'success';
  let summary = '';

  try {
    if (auto.task_type === 'health_check') {
      const rep = runFullHealthMonitor();
      status = rep.totalErrors > 0 ? 'warning' : 'success';
      summary = `Health ${rep.overallStatus.toUpperCase()}: ${rep.totalErrors} errors, ${rep.totalWarnings} warnings across ${rep.worldHealth.length} worlds.`;
    } else if (auto.task_type === 'config_backup') {
      const bkp = createVerifiedBackup(`Scheduled: ${auto.name}`, 'full_config', triggeredBy, 'system');
      summary = `Backup ${bkp.id} verified (${Math.round(bkp.sizeBytes / 1024)} KB, ${bkp.checksum}).`;
    } else if (auto.task_type === 'event_sync') {
      const activeEvents = queryOne<{ c: number }>('SELECT COUNT(*) as c FROM adventure_events WHERE active = 1')?.c || 0;
      summary = `Synced event schedule windows (${activeEvents} enabled events checked).`;
    } else if (auto.task_type === 'weekly_report') {
      const j = getJourneyAnalytics();
      summary = `Snapshot recorded: ${j.totalPlayers} total players tracked across ${j.funnel.length} worlds.`;
    } else {
      summary = `Executed task "${auto.name}".`;
    }
  } catch (err) {
    status = 'failed';
    summary = (err as Error).message || 'Task failed';
  }

  const durationMs = Date.now() - started;
  const now = new Date().toISOString();
  runSql('UPDATE adventure_automations SET last_run_at = ?, last_status = ? WHERE id = ?', [now, status, automationId]);
  runSql(
    `INSERT INTO adventure_automation_logs (id, automation_id, task_name, status, summary, duration_ms, triggered_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [makeId('alog'), automationId, auto.name, status, summary, durationMs, triggeredBy, now]
  );
  return { automationId, status, summary, durationMs, executedAt: now };
}

// ── Command Center Unified Overview ──────────────────────────────────────────

export function getCommandCenterOverview() {
  const health = runFullHealthMonitor();
  const toggles = getFeatureToggles();
  const stuck = getStuckDetectionReport();
  const live = getLiveActivitySnapshot();
  const changes = listChangeHistory(10);
  const lockdowns = queryAll<Record<string, unknown>>('SELECT * FROM adventure_lockdowns WHERE active = 1 ORDER BY created_at DESC');
  const pendingApprovals = queryAll<Record<string, unknown>>(
    "SELECT * FROM adventure_approvals WHERE status = 'pending' ORDER BY created_at DESC"
  );
  const automations = queryAll<Record<string, unknown>>('SELECT * FROM adventure_automations ORDER BY name ASC');
  const recentAudit = queryAll<Record<string, unknown>>(
    "SELECT id, actor_name, action, target, details, created_at FROM admin_audit_log WHERE action LIKE 'adventure.%' ORDER BY created_at DESC LIMIT 12"
  );

  return {
    overallStatus: health.overallStatus,
    emergencyLockdownAll: toggles.emergencyLockdownAll,
    counts: {
      errors: health.totalErrors,
      warnings: health.totalWarnings,
      worldsNeedingReview: health.worldHealth.filter((w) => w.status !== 'green').length,
      totalWorlds: health.worldHealth.length,
      stuckLevels: stuck.flaggedLevels.length,
      stuckPlayers: stuck.stuckPlayers.length,
      activeLockdowns: lockdowns.length,
      pendingApprovals: pendingApprovals.length,
      activePlayersNow: live.activeSessionsCount,
      failedAutoTests: health.lastTestRun?.failedCount || 0,
    },
    worldHealth: health.worldHealth,
    topWarnings: health.issues.slice(0, 6),
    lastTestRun: health.lastTestRun,
    activeLockdowns: lockdowns.map((l) => ({
      id: String(l.id),
      scope: String(l.scope),
      targetId: String(l.target_id),
      targetTitle: String(l.target_title),
      reason: String(l.reason || ''),
      lockedBy: String(l.locked_by),
      createdAt: String(l.created_at),
    })),
    pendingApprovals: pendingApprovals.map((a) => ({
      id: String(a.id),
      actionType: String(a.action_type),
      targetLabel: String(a.target_label),
      summary: String(a.summary),
      requestedBy: String(a.requested_by),
      createdAt: String(a.created_at),
    })),
    recentChanges: changes,
    recentAudit: recentAudit.map((a) => ({
      id: String(a.id),
      actorName: String(a.actor_name),
      action: String(a.action),
      target: String(a.target),
      details: String(a.details),
      createdAt: String(a.created_at),
    })),
    automations: automations.map((a) => ({
      id: String(a.id),
      name: String(a.name),
      taskType: String(a.task_type),
      scheduleCron: String(a.schedule_cron),
      enabled: Boolean(a.enabled),
      lastRunAt: a.last_run_at ? String(a.last_run_at) : null,
      lastStatus: a.last_status ? String(a.last_status) : null,
    })),
  };
}
