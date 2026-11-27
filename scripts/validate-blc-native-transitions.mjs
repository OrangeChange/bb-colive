import assert from 'node:assert/strict';

export async function validateBlcNativeTransitions({ launch, save, pause }) {
  const instance = await launch(), { page } = instance;
  const result = { errors: [], baseline: process.env.BLC_TRANSITION_BASELINE === '1' };
  page.on('pageerror', error => result.errors.push(error.message));
  const anchor = area => area.evaluate(area => {
    const bounds = area.getBoundingClientRect();
    const row = [...area.querySelectorAll('.event-row-slot[data-index]')].find(row => row.getBoundingClientRect().bottom > bounds.top + 2);
    return { id: row.dataset.eventId, offset: row.getBoundingClientRect().top - bounds.top, scrollTop: area.scrollTop };
  });
  try {
    await page.waitForFunction(() => window.laplaceWorkbench && window.laplaceWorkbench.phase() !== 'restoring');
    await page.evaluate(() => window.laplaceWorkbench.prepare(0, 'blivechat-open'));
    const collapse = page.getByRole('button', { name: '收起功能面板', exact: true });
    if (await collapse.isVisible()) await collapse.click();
    await page.getByRole('radio', { name: '布局：多区', exact: true }).click();
    await page.evaluate(() => window.laplaceWorkbench.prepare(10000, 'blivechat-open')); await pause(1600);
    const hosts = page.locator('[data-blc-shared-feed]');
    const main = hosts.nth(0).locator('.event-area').first(), interaction = hosts.nth(1).locator('.event-area').first();
    for (const area of [main, interaction]) { await area.hover(); await page.mouse.wheel(0, -700); await pause(500); }
    result.beforeScale = { main: await anchor(main), interaction: await anchor(interaction) };
    await page.evaluate(() => window.laplaceWorkbench.setBlcScale('blivechat-open', 1.25)); await pause(1000);
    result.afterScale = { main: await anchor(main), interaction: await anchor(interaction) };
    await page.evaluate(() => window.laplaceWorkbench.setBlcScale('blivechat-open', 1)); await pause(800);
    result.afterScaleRestore = { main: await anchor(main), interaction: await anchor(interaction) };
    if (!result.baseline) {
      await interaction.evaluate(area => { area.scrollTop = Math.min(1500, area.scrollHeight - area.clientHeight - 100); }); await pause(600);
      result.beforeMixed = await anchor(interaction);
      assert(result.beforeMixed.scrollTop > 100);
      await page.evaluate(() => window.laplaceWorkbench.setInteractionLike(true)); await pause(1000);
      result.mixed = await anchor(interaction);
      assert.equal(await hosts.nth(1).getAttribute('data-blc-native-partition'), null);
      assert.equal(result.mixed.id, result.beforeMixed.id, '历史阅读时转为混排保持事件');
      assert(Math.abs(result.mixed.offset - result.beforeMixed.offset) < 1, '历史阅读时转为混排保持偏移');
      await page.evaluate(() => window.laplaceWorkbench.setInteractionLike(false)); await pause(1000);
      result.restored = await anchor(interaction);
      assert.equal(await hosts.nth(1).getAttribute('data-blc-native-partition'), 'true');
      assert.equal(result.restored.id, result.beforeMixed.id, '历史阅读时恢复纯原生保持事件');
      assert(Math.abs(result.restored.offset - result.beforeMixed.offset) < 1, '历史阅读时恢复纯原生保持偏移');
      await page.locator('[data-scene-toolbar]').getByRole('button', { name: '互动', exact: true }).click(); await pause(250);
      await page.locator('[data-scene-toolbar]').getByRole('button', { name: '互动', exact: true }).click(); await pause(700);
      result.afterHide = await anchor(interaction);
      assert.equal(result.afterHide.id, result.restored.id, '历史阅读时隐藏恢复保持事件');
      assert(Math.abs(result.afterHide.offset - result.restored.offset) < 1, '历史阅读时隐藏恢复保持偏移');
    }
    assert.deepEqual(result.errors, []);
    console.log(JSON.stringify(result));
  } catch (error) { result.failure = error.stack; throw error; }
  finally { await save(result.baseline ? 'transitions-baseline.json' : 'transitions-partition.json', result); await instance.close(); }
}
