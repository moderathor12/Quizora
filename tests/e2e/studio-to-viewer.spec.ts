import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const STUDIO_URL = 'http://localhost:4173';
const VIEWER_URL = 'http://localhost:4174';

test.describe('Studio to Viewer E2E', () => {
  test('creates a quiz in Studio, exports .quizx, opens and plays it in Viewer', async ({
    page,
  }, testInfo) => {
    // 1. Open Quizora Studio Dashboard
    await page.goto(STUDIO_URL);
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

    // 2. Create a new quiz
    await page.getByRole('main').getByRole('button', { name: 'New Quiz' }).click();
    await expect(page.getByLabel('Quiz title')).toBeVisible();

    // 3. Edit quiz title
    const titleInput = page.getByLabel('Quiz title');
    await titleInput.fill('E2E Geography Quiz');

    // 4. Add a Multiple Choice question and verify the + Add dropdown is not clipped
    await page.getByRole('button', { name: 'Add question' }).click();
    const mcBtn = page.getByRole('button', { name: 'Multiple Choice' });
    await expect(mcBtn).toBeVisible();
    const mcBox = await mcBtn.boundingBox();
    expect(mcBox).not.toBeNull();
    expect(mcBox!.width).toBeGreaterThan(150);
    await mcBtn.click();

    const questionTextarea = page.locator('textarea').first();
    await expect(questionTextarea).toBeVisible();
    await questionTextarea.fill('What is the capital of Azerbaijan?');

    // Upload a valid 1x1 PNG image to the question
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const pngPath = path.join(testInfo.outputDir, 'sample.png');
    fs.mkdirSync(testInfo.outputDir, { recursive: true });
    fs.writeFileSync(pngPath, Buffer.from(pngBase64, 'base64'));
    await page.locator('input[type="file"]').first().setInputFiles(pngPath);
    await expect(page.locator('img').first()).toBeVisible();

    // Fill first two option inputs (Option 1 is correct by default)
    const optionInputs = page.locator('input[placeholder^="Option"]');
    await optionInputs.nth(0).fill('Baku');
    await optionInputs.nth(1).fill('Ganja');

    // 5. Export as .quizx and capture downloaded file
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export/i }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('e2e_geography_quiz.quizx');
    const quizxPath = path.join(testInfo.outputDir, download.suggestedFilename());
    await download.saveAs(quizxPath);
    expect(fs.existsSync(quizxPath)).toBe(true);

    // 6. Open Quizora Viewer
    await page.goto(VIEWER_URL);
    await expect(page.getByText('Create. Export. Play.')).toBeVisible();

    // 7. Open the exported .quizx via file chooser
    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Open Quiz File', exact: true }).click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(quizxPath);

    // 8. Verify QuizPreviewPanel shows the exported quiz
    await expect(page.getByRole('heading', { name: 'E2E Geography Quiz' })).toBeVisible();
    await page.getByRole('button', { name: 'Start Quiz →' }).click();

    // 9. Select mode and start game
    await expect(page.getByRole('heading', { name: 'Select Game Mode' })).toBeVisible();
    await page.getByRole('button', { name: 'Start Game →' }).click();

    // 10. Play question 1 and verify embedded image actually renders (naturalWidth > 0)
    await expect(page.getByText('What is the capital of Azerbaijan?')).toBeVisible();
    const img = page.getByAltText('Question media');
    await expect(img).toBeVisible();
    const imgLoaded = await img.evaluate(
      (el: HTMLImageElement) => el.complete && el.naturalWidth > 0
    );
    expect(imgLoaded).toBe(true);
    await page.getByRole('button', { name: 'Baku' }).click();

    // Answer reveal
    await expect(page.getByText(/Correct!/)).toBeVisible();
    await page.getByRole('button', { name: /Finish/ }).click();

    // 11. Final Results screen
    await expect(page.getByRole('heading', { name: /Final Results/ })).toBeVisible();
    await expect(page.getByText('100%')).toBeVisible();
  });
});
