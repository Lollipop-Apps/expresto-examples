{
  "scheduler": {
    "enabled": true,
    "mode": "attached",
    "jobs": {
      "clockDemo": {
        "enabled": true,
        "cron": "*/10 * * * * *",
        "module": "./apps/server/src/jobs/clockDemo.job.ts"
      },
      "flakyDemo": {
        "enabled": true,
        "cron": "*/15 * * * * *",
        "module": "./apps/server/src/jobs/flakyDemo.job.ts",
        "timeout": 2000,
        "retry": 2,
        "backoff": {
          "mode": "exponential",
          "baseMs": 1000,
          "maxMs": 4000
        }
      },
      "slowDemo": {
        "enabled": true,
        "cron": "*/2 * * * * *",
        "module": "./apps/server/src/jobs/slowDemo.job.ts"
      },
      "contextDemo": {
        "enabled": true,
        "cron": "*/10 * * * * *",
        "module": "./apps/server/src/jobs/contextDemo.job.ts"
      }
    }
  }
}
