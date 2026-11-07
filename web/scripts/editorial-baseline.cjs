// Synthetic browser-only visual baseline. Never connect this script to real accounts or data.
const { chromium } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const base = 'http://127.0.0.1:31847';
const output = path.resolve(__dirname, '../../docs/agents/evidence/issue-347');
const session = { draftScope: 'synthetic-scope', user: { displayName: 'Autora Exemplo', email: 'autora@example.invalid' }, activeWorkspace: { name: 'Workspace sintético', role: 'OWNER' } };
const book = { id: 'book-fixture', title: 'Livro de exemplo', subtitle: null, description: null, status: 'WRITING', targetWordCount: null, relationship: 'OWNER', role: null, capabilities: ['READ_MANUSCRIPT', 'MUTATE_MANUSCRIPT_STRUCTURE', 'READ_CANONICAL_PLANNING', 'EDIT_CANONICAL_PLANNING', 'READ_NOTEBOOK', 'EDIT_NOTEBOOK', 'EXPORT_MANUSCRIPT', 'EXPORT_NOTEBOOK', 'READ_SCENE_VERSIONS'], contextualCapabilities: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const outline = { id: book.id, title: book.title, status: book.status, wordCount: 0, sections: [] };
const sizes = [ ['desktop', 1440, 900], ['compacto', 820, 540], ['refluxo-200-aproximado', 720, 450] ];

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.E2E_BROWSER_EXECUTABLE, headless: true });
  console.log('browser:', browser.version());
  try {
    for (const [size, width, height] of sizes) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      let mode = 'signed-in';
      await context.route('**/api/**', async route => {
        const pathname = new URL(route.request().url()).pathname;
        if (route.request().method() !== 'GET') return route.fulfill({ status: 403, json: { message: 'Synthetic fixture: mutation disabled' } });
        if (pathname === '/api/auth/me') return mode === 'anonymous' ? route.fulfill({ status: 401, json: {} }) : route.fulfill({ json: session });
        if (pathname === '/api/books') return route.fulfill({ json: [] });
        if (pathname === '/api/books/book-fixture') return route.fulfill({ json: book });
        if (pathname === '/api/books/book-fixture/outline') return route.fulfill({ json: outline });
        if (/\/(characters|locations|items|categories|notes)$/.test(pathname)) {
          if (mode === 'error') return route.fulfill({ status: 500, json: { message: 'Synthetic failure' } });
          if (mode === 'loading') return new Promise(resolve => setTimeout(() => { void route.fulfill({ json: [] }).finally(resolve); }, 15000));
          return route.fulfill({ json: [] });
        }
        return route.fulfill({ status: 404, json: { message: 'Synthetic endpoint not configured' } });
      });
      const page = await context.newPage();
      async function capture(name, url, selector) {
        await page.goto(base + url, { waitUntil: 'domcontentloaded' });
        await page.locator(selector).first().waitFor({ state: 'visible', timeout: 30000 });
        await page.screenshot({ path: path.join(output, `${size}-${name}.png`), animations: 'disabled' });
        console.log(`${size} ${name} PASS`);
      }
      mode = 'anonymous';
      await capture('login', '/login', 'h1');
      await capture('cadastro', '/register', 'h1');
      mode = 'signed-in';
      await capture('biblioteca-vazia', '/library', 'text=Sua biblioteca ainda está vazia');
      for (const [name, tab, selector] of [
        ['cenas-vazio', '', 'text=Selecione uma cena'],
        ['personagens-vazio', '?tab=characters', 'text=Nenhum personagem ainda'],
        ['locais-vazio', '?tab=locations', 'h1:has-text("Localizações")'],
        ['itens-vazio', '?tab=items', 'h1:has-text("Itens")'],
        ['caderno-vazio', '?tab=notebook', 'h1:has-text("Caderno")'],
        ['storyboard-vazio', '?tab=storyboard', 'text=Storyboard'],
        ['kanban-vazio', '?tab=kanban', 'text=Kanban'],
      ]) {
        await capture(name, '/books/book-fixture' + tab, selector);
        if (name === 'personagens-vazio') {
          await page.getByRole('button', { name: 'Novo personagem' }).click();
          await page.getByLabel('Nome', { exact: true }).waitFor({ state: 'visible' });
          await page.screenshot({ path: path.join(output, `${size}-personagens-criacao.png`), animations: 'disabled' });
          console.log(`${size} personagens-criacao PASS`);
        }
      }
      mode = 'loading';
      await capture('personagens-carregando', '/books/book-fixture?tab=characters', 'text=Carregando personagens');
      mode = 'error';
      await capture('personagens-erro', '/books/book-fixture?tab=characters', 'text=Não foi possível carregar os personagens');
      await context.close();
    }
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
