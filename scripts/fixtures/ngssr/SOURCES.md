# Sources

Each file has a comment line naming its source added at the top; otherwise unchanged.

- `angular-cli.server.ts`: the Angular CLI's SSR server template (angular/angular-cli, MIT) at c4028e8, with its
  `browserDistDirectory` placeholder filled in as `browser`.
- `ifuyun.server.ts`, `ifuyun.app.config.ts`: ifuyun/ifuyun.com (MIT), `projects/www/src/` at a931fe4. allowedHosts from an
  environment file, and includeRequestsWithAuthHeaders: true.
- `ngx-device-detector.server.ts`: AhsanAyaz/ngx-device-detector (MIT), `projects/demo/server.ts` at ba40981. CommonEngine.
