import React, { useEffect, useState } from 'react';
import { ExternalLink, Globe, Image, Mail, Megaphone, Plus, Trash2 } from 'lucide-react';
import { academyApi } from '../../../lib/api.ts';

interface AdminGrowthTabProps {
  initialSection?: 'seo' | 'media' | 'emails' | 'announcements';
  onNotify: (msg: string) => void;
}

export const AdminGrowthTab: React.FC<AdminGrowthTabProps> = ({ initialSection = 'seo', onNotify }) => {
  const [section, setSection] = useState<'seo' | 'media' | 'emails' | 'announcements'>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // SEO state
  const [seo, setSeo] = useState<Record<string, string>>({});
  const [redirects, setRedirects] = useState<{ id: string; from_path: string; to_path: string; status_code: number }[]>([]);
  const [issues, setIssues] = useState<{ id: string; name: string; issue: string }[]>([]);
  const [fromPath, setFromPath] = useState('');
  const [toPath, setToPath] = useState('');

  // Media state
  const [assets, setAssets] = useState<{ id: string; name: string; kind: string; url: string; alt_text: string }[]>([]);
  const [mName, setMName] = useState('');
  const [mUrl, setMUrl] = useState('');
  const [mKind, setMKind] = useState<'image' | 'diagram' | 'document'>('image');
  const [mAlt, setMAlt] = useState('');

  // Emails state
  const [templates, setTemplates] = useState<{ key: string; name: string; subject: string; body: string; enabled: number }[]>([]);

  // Announcements state
  const [announcements, setAnnouncements] = useState<{ id: string; title: string; message: string; severity: string; active: number }[]>([]);
  const [aTitle, setATitle] = useState('');
  const [aMessage, setAMessage] = useState('');
  const [aSeverity, setASeverity] = useState<'info' | 'success' | 'warning' | 'critical'>('info');

  const loadSeo = async () => {
    const r = await academyApi.adminSeo();
    setSeo({
      metaTitle: String(r.seo.metaTitle || ''),
      metaDescription: String(r.seo.metaDescription || ''),
      canonicalUrl: String(r.seo.canonicalUrl || ''),
      ogImageUrl: String(r.seo.ogImageUrl || ''),
      robotsTxt: String(r.seo.robotsTxt || 'User-agent: *\nAllow: /'),
      schemaOrgType: String(r.seo.schemaOrgType || 'EducationalOrganization'),
    });
    setRedirects(r.redirects as unknown as typeof redirects);
    setIssues(r.issues);
  };

  const loadMedia = async () => {
    const r = await academyApi.adminMedia();
    setAssets(r.assets as unknown as typeof assets);
  };

  const loadEmails = async () => {
    const r = await academyApi.adminEmails();
    setTemplates(r.templates as unknown as typeof templates);
  };

  const loadAnnouncements = async () => {
    const r = await academyApi.adminAnnouncements();
    setAnnouncements(r.announcements as unknown as typeof announcements);
  };

  useEffect(() => {
    const run = async () => {
      try {
        if (section === 'seo') await loadSeo();
        if (section === 'media') await loadMedia();
        if (section === 'emails') await loadEmails();
        if (section === 'announcements') await loadAnnouncements();
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'Unable to load section.');
      }
    };
    void run();
  }, [section]);

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700/60 dark:bg-[#182235]">
        {[
          { id: 'seo', label: 'SEO & Sitemap', icon: Globe },
          { id: 'media', label: 'Media Library', icon: Image },
          { id: 'emails', label: 'Email Templates', icon: Mail },
          { id: 'announcements', label: 'Announcements', icon: Megaphone },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id as typeof section)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              section === id ? 'bg-[#E5B85C] text-[#101827]' : 'text-slate-600 dark:text-[#AAB7C9]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {section === 'seo' && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 lg:col-span-2 dark:border-slate-700/60 dark:bg-[#182235]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Global Meta, Schema &amp; robots.txt</h3>
              <div className="flex items-center gap-3 text-xs font-semibold text-amber-600 dark:text-[#E5B85C]">
                <a href="/robots.txt" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                  robots.txt <ExternalLink className="h-3 w-3" />
                </a>
                <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                  sitemap.xml <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">Default SEO Title</span>
                <input
                  value={seo.metaTitle || ''}
                  onChange={(e) => setSeo({ ...seo, metaTitle: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Schema.org Type</span>
                <input
                  value={seo.schemaOrgType || ''}
                  onChange={(e) => setSeo({ ...seo, schemaOrgType: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-500">Meta Description</span>
                <textarea
                  rows={2}
                  value={seo.metaDescription || ''}
                  onChange={(e) => setSeo({ ...seo, metaDescription: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Canonical Base URL</span>
                <input
                  value={seo.canonicalUrl || ''}
                  onChange={(e) => setSeo({ ...seo, canonicalUrl: e.target.value })}
                  placeholder="https://youracademy.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Social Share Image URL</span>
                <input
                  value={seo.ogImageUrl || ''}
                  onChange={(e) => setSeo({ ...seo, ogImageUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-500">robots.txt Content</span>
                <textarea
                  rows={3}
                  value={seo.robotsTxt || ''}
                  onChange={(e) => setSeo({ ...seo, robotsTxt: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#101827] dark:text-[#F8FAFC]"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={async () => {
                await academyApi.adminSaveSeo(seo);
                onNotify('SEO settings saved.');
              }}
              className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]"
            >
              Save SEO Settings
            </button>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">URL Redirects</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await academyApi.adminCreateRedirect(fromPath, toPath, '301');
                    setFromPath('');
                    setToPath('');
                    await loadSeo();
                    onNotify('Redirect added.');
                  } catch (err) {
                    onNotify(err instanceof Error ? err.message : 'Paths must start with /');
                  }
                }}
                className="space-y-2 text-xs"
              >
                <input
                  value={fromPath}
                  onChange={(e) => setFromPath(e.target.value)}
                  placeholder="/old-path"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]"
                />
                <input
                  value={toPath}
                  onChange={(e) => setToPath(e.target.value)}
                  placeholder="/new-path"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-[#101827]"
                />
                <button type="submit" className="w-full rounded-lg border border-slate-200 py-1.5 font-semibold hover:border-[#E5B85C] dark:border-slate-700">
                  Add 301 Redirect
                </button>
              </form>
              <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {redirects.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-1.5">
                    <span className="truncate font-mono text-[11px]">{r.from_path} → {r.to_path}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await academyApi.adminDeleteRedirect(r.id);
                        await loadSeo();
                      }}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 dark:border-slate-700/60 dark:bg-[#182235]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">SEO Audit ({issues.length})</h3>
              {issues.length === 0 ? (
                <p className="text-xs text-emerald-600 dark:text-[#22C55E]">All openings and lessons have metadata copy.</p>
              ) : (
                issues.slice(0, 6).map((i) => (
                  <div key={i.id} className="text-xs border-b border-slate-100 pb-1.5 last:border-0 dark:border-slate-800">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">{i.name}</p>
                    <p className="text-[11px] text-amber-600 dark:text-[#E5B85C]">{i.issue}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {section === 'media' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await academyApi.adminCreateMedia({ name: mName, kind: mKind, url: mUrl, altText: mAlt });
                setMName('');
                setMUrl('');
                setMAlt('');
                await loadMedia();
                onNotify('Asset added to Media Library.');
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Invalid asset URL.');
              }
            }}
            className="grid gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-700/60 dark:bg-[#182235]"
          >
            <input required value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Asset name" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]" />
            <input required value={mUrl} onChange={(e) => setMUrl(e.target.value)} placeholder="https://... asset URL" className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]" />
            <select value={mKind} onChange={(e) => setMKind(e.target.value as 'image' | 'diagram' | 'document')} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]">
              <option value="image">Image</option>
              <option value="diagram">Diagram</option>
              <option value="document">Document</option>
            </select>
            <input value={mAlt} onChange={(e) => setMAlt(e.target.value)} placeholder="Alt text for accessibility" className="sm:col-span-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#E5B85C] px-3 py-2 text-xs font-semibold text-[#101827]">
              <Plus className="h-3.5 w-3.5" /> Add Asset
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {assets.length === 0 ? (
              <p className="text-xs text-slate-500">No media assets saved yet.</p>
            ) : (
              assets.map((a) => (
                <div key={a.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 dark:border-slate-700/60 dark:bg-[#182235]">
                  <div className="flex items-start justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{a.name}</p>
                      <p className="text-[11px] capitalize text-slate-400">{a.kind}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await academyApi.adminDeleteMedia(a.id);
                        await loadMedia();
                      }}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="truncate font-mono text-[11px] text-slate-500">{a.url}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'emails' && (
        <div className="space-y-4">
          {templates.map((t) => (
            <div key={t.key} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">{t.name}</h4>
                  <p className="font-mono text-[11px] text-slate-400">{t.key}</p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#AAB7C9]">
                  <input
                    type="checkbox"
                    checked={t.enabled === 1}
                    onChange={(e) =>
                      setTemplates((prev) =>
                        prev.map((x) => (x.key === t.key ? { ...x, enabled: e.target.checked ? 1 : 0 } : x))
                      )
                    }
                  />
                  Enabled
                </label>
              </div>
              <input
                value={t.subject}
                onChange={(e) =>
                  setTemplates((prev) => prev.map((x) => (x.key === t.key ? { ...x, subject: e.target.value } : x)))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]"
              />
              <textarea
                rows={3}
                value={t.body}
                onChange={(e) =>
                  setTemplates((prev) => prev.map((x) => (x.key === t.key ? { ...x, body: e.target.value } : x)))
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]"
              />
              <button
                type="button"
                onClick={async () => {
                  await academyApi.adminSaveEmail(t.key, {
                    subject: t.subject,
                    body: t.body,
                    enabled: t.enabled === 1,
                  });
                  onNotify(`Saved "${t.name}" template.`);
                }}
                className="rounded-xl bg-[#E5B85C] px-3.5 py-1.5 text-xs font-semibold text-[#101827]"
              >
                Save Template
              </button>
            </div>
          ))}
        </div>
      )}

      {section === 'announcements' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await academyApi.adminCreateAnnouncement({
                  title: aTitle,
                  message: aMessage,
                  severity: aSeverity,
                  active: true,
                });
                setATitle('');
                setAMessage('');
                await loadAnnouncements();
                onNotify('Live announcement published.');
              } catch (err) {
                onNotify(err instanceof Error ? err.message : 'Could not publish announcement.');
              }
            }}
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-700/60 dark:bg-[#182235]"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">Publish Live Site Banner</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                required
                value={aTitle}
                onChange={(e) => setATitle(e.target.value)}
                placeholder="Headline (e.g. Weekend Tournament)"
                className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]"
              />
              <select
                value={aSeverity}
                onChange={(e) => setASeverity(e.target.value as typeof aSeverity)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]"
              >
                <option value="info">Info</option>
                <option value="success">Success</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <input
              required
              value={aMessage}
              onChange={(e) => setAMessage(e.target.value)}
              placeholder="Message shown to all users across the academy"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#101827]"
            />
            <button type="submit" className="rounded-xl bg-[#E5B85C] px-4 py-2 text-xs font-semibold text-[#101827]">
              Publish Banner
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100 dark:border-slate-700/60 dark:bg-[#182235] dark:divide-slate-800">
            {announcements.length === 0 ? (
              <p className="p-6 text-xs text-slate-500">No announcements created yet.</p>
            ) : (
              announcements.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {a.title} <span className="ml-2 text-[11px] font-medium capitalize text-amber-600 dark:text-[#E5B85C]">{a.severity}</span>
                    </p>
                    <p className="text-slate-600 dark:text-[#AAB7C9]">{a.message}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await academyApi.adminToggleAnnouncement(a.id, a.active !== 1);
                        await loadAnnouncements();
                        onNotify(a.active === 1 ? 'Announcement hidden.' : 'Announcement activated.');
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                        a.active === 1 ? 'border-emerald-500/40 text-emerald-600 dark:text-[#22C55E]' : 'border-slate-300 text-slate-500'
                      }`}
                    >
                      {a.active === 1 ? 'Active' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await academyApi.adminDeleteAnnouncement(a.id);
                        await loadAnnouncements();
                        onNotify('Announcement deleted.');
                      }}
                      className="p-1 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
