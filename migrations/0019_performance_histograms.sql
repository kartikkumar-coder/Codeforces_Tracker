CREATE TABLE IF NOT EXISTS performance_budgets (
  day INTEGER PRIMARY KEY, hits INTEGER NOT NULL, claim TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS performance_histograms (
  day INTEGER NOT NULL, route TEXT NOT NULL, device TEXT NOT NULL,
  metric TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL,
  PRIMARY KEY (day, route, device, metric, bucket)
);
