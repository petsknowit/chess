import type { Database } from 'sql.js';

export function initEnterpriseDb(db: Database): void {
  const now = new Date().toISOString();
  const in7d = new Date(Date.now() + 7 * 86400000).toISOString();
  const in30d = new Date(Date.now() + 30 * 86400000).toISOString();

  db.run(`
    -- Engagement, Competitions, Tournaments, Badges, Certificates, Paths & Leaderboards
    CREATE TABLE IF NOT EXISTS engagement_items (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      reward_points INTEGER NOT NULL DEFAULT 0,
      xp_bonus INTEGER NOT NULL DEFAULT 0,
      eligibility TEXT NOT NULL DEFAULT 'all',
      rules_json TEXT NOT NULL DEFAULT '{}',
      starts_at TEXT,
      expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      participants_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Advanced Communication Center
    CREATE TABLE IF NOT EXISTS comm_campaigns (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'all',
      status TEXT NOT NULL DEFAULT 'draft',
      scheduled_at TEXT,
      sent_at TEXT,
      recipients_count INTEGER NOT NULL DEFAULT 0,
      delivered_count INTEGER NOT NULL DEFAULT 0,
      bounced_count INTEGER NOT NULL DEFAULT 0,
      opened_count INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT 'Admin',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_inbox (
      id TEXT PRIMARY KEY,
      severity TEXT NOT NULL DEFAULT 'info',
      category TEXT NOT NULL DEFAULT 'system',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      link_tab TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    -- Advanced Website Protection
    CREATE TABLE IF NOT EXISTS security_ip_allowlist (
      id TEXT PRIMARY KEY,
      ip_cidr TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL DEFAULT '',
      added_by TEXT NOT NULL DEFAULT 'Admin',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_approvals (
      id TEXT PRIMARY KEY,
      action_type TEXT NOT NULL,
      target_label TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      reason TEXT NOT NULL DEFAULT '',
      requested_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_ops_log (
      id TEXT PRIMARY KEY,
      operation TEXT NOT NULL,
      status TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    -- Revenue & Subscriptions Extensions
    CREATE TABLE IF NOT EXISTS discount_codes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      discount_type TEXT NOT NULL DEFAULT 'percent',
      discount_value INTEGER NOT NULL DEFAULT 10,
      applies_to TEXT NOT NULL DEFAULT 'all',
      max_uses INTEGER,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refund_records (
      id TEXT PRIMARY KEY,
      billing_event_id TEXT,
      user_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL DEFAULT '',
      provider_status TEXT NOT NULL DEFAULT 'pending',
      processed_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Content Quality Control
    CREATE TABLE IF NOT EXISTS quality_issues (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'warning',
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_title TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      detected_at TEXT NOT NULL,
      resolved_at TEXT
    );

    -- Admin Productivity Tools
    CREATE TABLE IF NOT EXISTS calendar_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'lesson',
      scheduled_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'planned',
      owner_name TEXT NOT NULL DEFAULT 'Admin',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      assignee TEXT NOT NULL DEFAULT 'Unassigned',
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'todo',
      due_date TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_revisions (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_title TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      restored INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'guide',
      file_type TEXT NOT NULL DEFAULT 'pdf',
      url TEXT NOT NULL,
      size_label TEXT NOT NULL DEFAULT 'External',
      tags TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  const count = (table: string): number => {
    const res = db.exec(`SELECT COUNT(*) as c FROM ${table}`);
    if (!res.length || !res[0].values.length) return 0;
    return Number(res[0].values[0][0] || 0);
  };

  if (count('engagement_items') === 0) {
    const seeds: [string, string, string, string, number, number, string, string, string | null][] = [
      ['eng_daily_1', 'daily_challenge', 'Daily Opening Spotter', 'Find the strongest developing move in today’s featured opening position.', 40, 60, 'all', JSON.stringify({ streakEligible: true, maxPerDay: 1 }), in30d],
      ['eng_weekly_1', 'weekly_competition', 'Weekly Tactics Sprint', 'Climb the weekly leaderboard by completing puzzles accurately.', 150, 250, 'all', JSON.stringify({ minGames: 3, topWinners: 10 }), in7d],
      ['eng_tourn_1', 'monthly_tournament', 'Gambit Grand Prix Arena', 'Monthly Swiss tournament open to registered students.', 500, 1000, 'all', JSON.stringify({ timeControl: '5+3', rounds: 5, format: 'Swiss' }), in30d],
      ['eng_login_1', 'daily_login', 'Daily Login Bonus', 'Reward returning learners for signing in consecutively.', 15, 20, 'all', JSON.stringify({ day7Bonus: 100 }), null],
      ['eng_streak_1', 'streak_reward', '7-Day Learning Streak', 'Bonus points for completing one lesson or challenge for 7 straight days.', 100, 150, 'all', JSON.stringify({ requiredDays: 7 }), null],
      ['eng_badge_1', 'badge', 'Opening Theorist Badge', 'Awarded upon mastering 5 openings with 85%+ accuracy.', 120, 200, 'all', JSON.stringify({ requiredMastered: 5, icon: 'crown' }), null],
      ['eng_ref_1', 'referral_reward', 'Invite a Chess Partner', 'Earn bonus points when a referred friend completes their first lesson.', 200, 300, 'all', JSON.stringify({ requiresLesson: true }), null],
      ['eng_cert_1', 'certificate', 'Beginner Foundations Certificate', 'Issued automatically after completing all 10 Beginner Academy lessons.', 150, 250, 'all', JSON.stringify({ requiredLessons: 10, template: 'classic_gold' }), null],
      ['eng_path_1', 'learning_path', '1.e4 Opening Mastery Path', 'Italian Game → Scotch Game → Ruy Lopez → Sicilian Defense.', 300, 500, 'all', JSON.stringify({ openingIds: ['italian_game', 'scotch_game', 'ruy_lopez', 'sicilian_defense'] }), null],
      ['eng_season_1', 'seasonal_event', 'Winter Endgame Festival', 'Limited-time bonus XP across all Endgame & Checkmate trainers.', 250, 400, 'all', JSON.stringify({ xpMultiplier: 1.5 }), in30d],
      ['eng_lb_1', 'private_leaderboard', 'Club Study Group Ladder', 'Invite-only leaderboard for private coaching cohorts.', 0, 0, 'invite_only', JSON.stringify({ metric: 'xp', visibility: 'private' }), null],
    ];
    for (const s of seeds) {
      db.run(
        `INSERT INTO engagement_items (id, kind, title, description, reward_points, xp_bonus, eligibility, rules_json, starts_at, expires_at, active, participants_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
        [s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], now, s[8], now, now]
      );
    }
  }

  if (count('discount_codes') === 0) {
    db.run(
      `INSERT INTO discount_codes (id, code, discount_type, discount_value, applies_to, max_uses, used_count, expires_at, active, created_at)
       VALUES (?, ?, 'percent', 20, 'all', 250, 0, ?, 1, ?)`,
      ['dsc_welcome20', 'WELCOME20', in30d, now]
    );
    db.run(
      `INSERT INTO discount_codes (id, code, discount_type, discount_value, applies_to, max_uses, used_count, expires_at, active, created_at)
       VALUES (?, ?, 'percent', 30, 'annual', 100, 0, ?, 1, ?)`,
      ['dsc_annual30', 'ANNUALPRO30', in30d, now]
    );
  }

  if (count('comm_campaigns') === 0) {
    db.run(
      `INSERT INTO comm_campaigns (id, kind, subject, body, audience, status, scheduled_at, sent_at, recipients_count, delivered_count, bounced_count, opened_count, created_by, created_at)
       VALUES (?, 'welcome_sequence', 'Welcome to Gambit Academy', 'Start with the Beginner Assessment and earn your first 100 points today.', 'new_users', 'active', NULL, NULL, 0, 0, 0, 0, 'System', ?)`,
      ['cmp_welcome', now]
    );
    db.run(
      `INSERT INTO comm_campaigns (id, kind, subject, body, audience, status, scheduled_at, sent_at, recipients_count, delivered_count, bounced_count, opened_count, created_by, created_at)
       VALUES (?, 'inactivity_reminder', 'Your daily streak is waiting', 'Jump back in for a 3-minute opening puzzle to keep your learning streak alive.', 'inactive_7d', 'scheduled', ?, NULL, 0, 0, 0, 0, 'System', ?)`,
      ['cmp_inactive', in7d, now]
    );
  }

  if (count('admin_inbox') === 0) {
    db.run(
      `INSERT INTO admin_inbox (id, severity, category, title, message, link_tab, is_read, created_at)
       VALUES (?, 'info', 'system', 'Control Room Ready', 'Enterprise admin modules are initialized: Engagement, Communications, Protection, Quality Scanner, and Productivity tools are online.', 'control_room', 0, ?)`,
      ['inb_welcome', now]
    );
    db.run(
      `INSERT INTO admin_inbox (id, severity, category, title, message, link_tab, is_read, created_at)
       VALUES (?, 'warning', 'quality', 'Run Your First Quality Scan', 'Use the Content Quality Control Center to scan all 38 openings and visual lessons for missing explanations, illegal moves, and SEO gaps.', 'quality', 0, ?)`,
      ['inb_quality', now]
    );
  }

  if (count('calendar_items') === 0) {
    db.run(
      `INSERT INTO calendar_items (id, title, kind, scheduled_date, status, owner_name, notes, created_at)
       VALUES (?, 'Launch Winter Endgame Festival', 'event', ?, 'scheduled', 'Admin', '1.5x XP boost on endgame trainer exercises.', ?)`,
      ['cal_1', in7d.slice(0, 10), now]
    );
    db.run(
      `INSERT INTO calendar_items (id, title, kind, scheduled_date, status, owner_name, notes, created_at)
       VALUES (?, 'Publish Sicilian Dragon Masterclass', 'lesson', ?, 'planned', 'Admin', 'Pair with Yugoslav Attack visual lesson.', ?)`,
      ['cal_2', in30d.slice(0, 10), now]
    );
  }

  if (count('admin_tasks') === 0) {
    db.run(
      `INSERT INTO admin_tasks (id, title, description, assignee, priority, status, due_date, created_at)
       VALUES (?, 'Review new Pro opening pricing', 'Confirm Beginner ($9.99), Intermediate ($12.99), and Advanced ($14.99) bundle positioning.', 'Super Admin', 'medium', 'todo', ?, ?)`,
      ['tsk_1', in7d.slice(0, 10), now]
    );
  }

  if (count('admin_documents') === 0) {
    db.run(
      `INSERT INTO admin_documents (id, title, category, file_type, url, size_label, tags, created_at)
       VALUES (?, 'Beginner Opening Principles Cheat Sheet', 'guide', 'pdf', '/sitemap.xml', 'Template', 'beginner,principles', ?)`,
      ['doc_1', now]
    );
  }
}
