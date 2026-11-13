// Runs only against the ephemeral local stack in the #347 runbook. Never use real data.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const base = 'http://127.0.0.1:31848';
const out = path.resolve(__dirname, '../../docs/agents/evidence/issue-347');
const content = 'Texto sintético para verificar a persistência da cena.';

async function main() {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'iwrite347-browser-'));
  const extension = path.join(temporary, 'extension');
  fs.mkdirSync(extension);
  fs.writeFileSync(path.join(extension, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Synthetic zoom probe', version: '1.0', permissions: ['tabs'], background: { service_worker: 'background.js' } }));
  fs.writeFileSync(path.join(extension, 'background.js'), 'chrome.runtime.onInstalled.addListener(() => {});');
  let context;
  try {
    context = await chromium.launchPersistentContext(path.join(temporary, 'profile'), { executablePath: process.env.E2E_BROWSER_EXECUTABLE, headless: true, baseURL: base, viewport: { width: 1440, height: 900 }, ignoreDefaultArgs: ['--disable-extensions'], args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] });
  } catch (error) {
    fs.rmSync(temporary, { recursive: true, force: true });
    throw error;
  }
  const browser = context.browser();
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  async function snap(name) {
    await page.screenshot({ path: path.join(out, `integrado-${name}.png`), animations: 'disabled' });
  }
  async function post(url, data) {
    const cookie = (await context.cookies()).find(c => c.name === 'XSRF-TOKEN');
    const response = await page.request.post(url, { data, headers: { 'X-XSRF-TOKEN': cookie?.value || '' } });
    if (!response.ok()) throw new Error(`Falha no preparo sintético: HTTP ${response.status()}`);
    return response.json();
  }
  try {
    await page.goto('/login');
    await page.getByLabel('Email').fill('autor-a@iwrite.local');
    await page.getByLabel('Senha').fill(process.env.IWRITE_DEMO_AUTOR_A_PASSWORD);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page).toHaveURL(/\/library/);
    console.log('login A PASS');

    const book = await post('/api/books', { title: 'Livro de exemplo', description: null, subtitle: null, targetWordCount: null });
    const section = await post(`/api/books/${book.id}/sections`, { title: 'Parte de exemplo', type: 'PART', sortOrder: 0 });
    const chapter = await post(`/api/sections/${section.id}/chapters`, { title: 'Capítulo de exemplo', summary: null, sortOrder: 0 });
    const scene = await post(`/api/chapters/${chapter.id}/scenes`, { title: 'Cena de exemplo', summary: null, status: 'DRAFT', sortOrder: 0, contentJson: JSON.stringify({ type: 'doc', content: [] }), contentText: '' });
    await post(`/api/books/${book.id}/characters`, { name: 'Personagem de exemplo', nickname: 'Exemplo', narrativeFunction: 'Protagonista', goal: 'Investigar um mistério sintético' });
    await post(`/api/books/${book.id}/locations`, { name: 'Local de exemplo', type: 'Interior', description: 'Local sintético.' });
    await post(`/api/books/${book.id}/items`, { name: 'Objeto de exemplo', type: 'Objeto', description: 'Objeto sintético.' });
    console.log('dados sintéticos PASS');

    await page.goto('/library');
    await expect(page.getByText('Livro de exemplo').first()).toBeVisible();
    await snap('desktop-biblioteca');
    await page.goto('/dashboard');
    await expect(page.getByText('Carregando dashboard...')).toBeHidden();
    await expect(page.getByText(/Contribuições registradas entre/)).toBeVisible();
    await snap('desktop-dashboard-pessoal');

    const bookPath = `/books/${book.id}?sceneId=${scene.id}`;
    await page.goto(bookPath);
    const editor = page.getByTestId('scene-content-editor');
    await expect(editor).toBeVisible();
    await editor.fill(content);
    const save = page.waitForResponse(r => r.url().includes('/api/scenes/') && r.url().endsWith('/content') && r.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Salvar conteúdo', exact: true }).click();
    expect((await save).status()).toBe(200);
    await expect(page.getByText('Salvo').first()).toBeVisible();
    await page.reload();
    await expect(editor).toContainText(content);
    console.log('salvar e recarregar PASS');
    await snap('desktop-cena');
    await page.getByRole('button', { name: 'Expandir planejamento da cena' }).click();
    await expect(page.getByRole('button', { name: 'Salvar planejamento' })).toBeVisible();
    await snap('desktop-planejamento');
    await page.getByRole('button', { name: 'Recolher planejamento da cena' }).click();
    await page.getByRole('button', { name: /Hist/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Historico da cena' })).toBeVisible();
    await expect(dialog.getByText(content).first()).toBeVisible();
    await snap('desktop-historico');
    await page.keyboard.press('Escape');
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: /Fechar/ }).click();
    console.log('histórico persistido PASS');

    async function waitForTab(tab) {
      const marker = { characters: 'Personagem de exemplo', locations: 'Local de exemplo', items: 'Objeto de exemplo', notebook: 'Nenhuma nota no caderno', storyboard: 'Cena de exemplo', kanban: 'Cena de exemplo', overview: 'Total de palavras' }[tab];
      await expect.poll(async () => {
        const matches = await page.getByText(marker, { exact: true }).all();
        for (const match of matches) if (await match.isVisible()) return true;
        return false;
      }, { timeout: 20000 }).toBe(true);
    }
    for (const [size, width, height] of [['desktop', 1440, 900], ['compacto', 820, 540]]) {
      await page.setViewportSize({ width, height });
      for (const tab of ['characters', 'locations', 'items', 'notebook', 'storyboard', 'kanban', 'overview']) {
        console.log(`capture ${size} ${tab}`);
        await page.goto(`${bookPath}&tab=${tab}`);
        await waitForTab(tab);
        if (tab === 'characters') {
          await expect(page.getByText('Personagem de exemplo').first()).toBeVisible();
          await page.getByRole('button', { name: /Personagem de exemplo/ }).click();
          await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Personagem de exemplo');
        }
        await snap(`${size}-${tab}`);
        console.log(`${size} ${tab} PASS`);
      }
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${bookPath}&tab=characters`);
    await expect(page.getByText('Personagem de exemplo').first()).toBeVisible();
    await page.bringToFront();
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const zoom = await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.tabs.setZoom(tab.id, 2);
      return chrome.tabs.getZoom(tab.id);
    });
    expect(zoom).toBe(2);
    await expect.poll(() => page.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio }))).toEqual({ width: 720, dpr: 2 });
    await snap('zoom-200-personagens');
    for (const tab of ['locations', 'items', 'notebook', 'storyboard', 'kanban', 'overview']) {
      console.log(`capture zoom-200 ${tab}`);
      await page.goto(`${bookPath}&tab=${tab}`);
      await waitForTab(tab);
      await snap(`zoom-200-${tab}`);
    }
    await page.goto(bookPath);
    await expect(page.getByTestId('scene-content-editor')).toContainText(content);
    await snap('zoom-200-cena');
    console.log('zoom real 200% PASS (1440x900, CSS 720x450, DPR 2)');

    const second = await browser.newContext({ baseURL: base });
    try {
      const other = await second.newPage();
      await other.goto('/login');
      await other.getByLabel('Email').fill('autor-b@iwrite.local');
      await other.getByLabel('Senha').fill(process.env.IWRITE_DEMO_AUTOR_B_PASSWORD);
      await other.getByRole('button', { name: 'Entrar', exact: true }).click();
      await expect(other).toHaveURL(/\/library/);
      const response = await other.request.get(`/api/books/${book.id}`);
      expect(response.status()).toBe(404);
      console.log('login B e isolamento do livro A PASS');
    } finally { await second.close(); }
  } finally {
    try { await context.close(); } finally { fs.rmSync(temporary, { recursive: true, force: true }); }
  }
}
main().catch(error => { console.error(`Falha na captura integrada: ${error.message.split('\n')[0]}`); process.exitCode = 1; });
