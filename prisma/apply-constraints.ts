/* eslint-disable no-console */
/**
 * Applies prisma/sql/001_constraints.sql.
 *
 * Runs through Prisma rather than psql so it works anywhere Node does — no
 * PostgreSQL client tooling required on the developer's machine, which matters
 * on Windows where psql is rarely on PATH.
 *
 * These invariants live outside the Prisma schema because its schema language
 * cannot express CHECK constraints or partial indexes. Once a squashed migration
 * baseline exists they should move into it; see docs/adr/0003-data-model.md.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const file = join(process.cwd(), 'prisma', 'sql', '001_constraints.sql');
  const sql = readFileSync(file, 'utf8');

  // The file is one DO block plus several CREATE INDEX statements. Prisma's
  // $executeRawUnsafe sends a single statement, so the file is split on blank
  // lines between top-level statements rather than naively on every semicolon
  // (which would shred the DO block's body).
  const statements = splitTopLevel(sql);

  console.log(`Applying ${statements.length} statement(s) from 001_constraints.sql`);

  for (const [index, statement] of statements.entries()) {
    const preview = statement.replace(/\s+/g, ' ').slice(0, 72);
    try {
      await prisma.$executeRawUnsafe(statement);
      console.log(`  [${index + 1}/${statements.length}] ok   ${preview}…`);
    } catch (error) {
      console.error(`  [${index + 1}/${statements.length}] FAIL ${preview}…`);
      throw error;
    }
  }

  console.log('Constraints and partial indexes are in place.');
}

/**
 * Splits SQL into executable statements while treating `DO $$ … $$;` as atomic.
 */
function splitTopLevel(sql: string): string[] {
  const withoutComments = sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n');

  const statements: string[] = [];
  let buffer = '';
  let inDollarBlock = false;

  for (const line of withoutComments.split('\n')) {
    if (line.includes('$$')) {
      // A line may both open and close a block; count occurrences.
      const markers = (line.match(/\$\$/g) ?? []).length;
      if (markers % 2 === 1) inDollarBlock = !inDollarBlock;
    }

    buffer += `${line}\n`;

    if (!inDollarBlock && line.trimEnd().endsWith(';')) {
      const statement = buffer.trim().replace(/;$/, '').trim();
      if (statement) statements.push(statement);
      buffer = '';
    }
  }

  const tail = buffer.trim();
  if (tail) statements.push(tail.replace(/;$/, ''));

  return statements;
}

main()
  .catch((error: unknown) => {
    console.error('\nFailed to apply constraints.');
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
