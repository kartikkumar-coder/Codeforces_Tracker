export interface NotificationPreferences {
  handle: string;
  contest_reminder: boolean;
  rating_change: boolean;
  streak_reminder: boolean;
  weekly_summary: boolean;
  weekly_email: boolean;
  new_features: boolean;
  reminder_hour: number;
}

export interface NotificationSettings {
  preferences: NotificationPreferences;
  email_available: boolean;
  email_verified: boolean;
  email_failures: number;
}

export interface TrackerNotification {
  id: string;
  kind: 'contest_reminder' | 'rating_change' | 'streak_reminder' | 'weekly_summary' | 'new_features' | 'test';
  title: string;
  body: string;
  href: string;
  created_at: number;
  read_at: number | null;
}

export interface NotificationInbox {
  items: TrackerNotification[];
  unread: number;
  next_offset?: number | null;
}
