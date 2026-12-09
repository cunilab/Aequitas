import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PERMISSION = {
  DraftCreate: 'draft.create',
  DraftDiscardOwn: 'draft.discard_own',
  JournalPost: 'journal.post',
  PeriodLock: 'period.lock',
  PeriodReopen: 'period.reopen',
  VatSettle: 'vat.settle',
  BooksRead: 'books.read',
  ReportExport: 'report.export',
  ChartManage: 'chart.manage',
  CompanySettings: 'company.settings',
  MembershipManage: 'membership.manage',
  LoginRequest: 'login.request',
  SupportGrant: 'support.grant',
  OwnershipTransfer: 'ownership.transfer',
  ExportFull: 'export.full',
  SessionRevokeCompany: 'session.revoke_company',
};

export function assertRolePermissionsMatch() {
  const rust = readFileSync(path.join(root, 'crates/core/src/access.rs'), 'utf8');
  const ts = readFileSync(path.join(root, 'apps/web/src/lib/role-permissions.ts'), 'utf8');
  const fromRust = {};
  for (const match of rust.matchAll(/const ([A-Z]+): &\[Permission\] = &\[([\s\S]*?)\];/g)) {
    const role = match[1].toLowerCase();
    const names = [...match[2].matchAll(/Permission::([A-Za-z]+)/g)].map((item) => {
      const mapped = PERMISSION[item[1]];
      if (!mapped) throw new Error(`unmapped permission Permission::${item[1]}`);
      return mapped;
    });
    fromRust[role] = names;
  }
  const fromTs = {};
  const body = ts.slice(ts.indexOf('export const ROLE_PERMISSIONS'), ts.indexOf('export type BookAction'));
  for (const match of body.matchAll(/(\w+): \[([\s\S]*?)\]/g)) {
    fromTs[match[1]] = [...match[2].matchAll(/'([^']+)'/g)].map((item) => item[1]);
  }
  const roles = Object.keys(fromRust).sort();
  if (roles.join() !== Object.keys(fromTs).sort().join()) {
    throw new Error(`role lists differ: rust ${roles.join()} ts ${Object.keys(fromTs).sort().join()}`);
  }
  for (const role of roles) {
    const left = fromRust[role].join();
    const right = fromTs[role].join();
    if (left !== right) throw new Error(`${role} permissions differ\nrust ${left}\nts   ${right}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assertRolePermissionsMatch();
  console.log('role permissions match access.rs');
}
