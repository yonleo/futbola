import test from 'node:test';
import assert from 'node:assert/strict';
import { clubTheme, contrast, luminance } from '../src/utils/clubTheme';

test('UI club colors keep text and accents readable in both modes', () => {
  for (const mode of ['dark', 'light'] as const) for (const primaryColor of ['#ffffff', '#ffff00', '#000000', '#002200', '#ee0011']) {
    const theme = clubTheme({ primaryColor, secondaryColor: primaryColor }, mode);
    assert.ok(contrast(theme['--club-primary'], theme['--club-on-primary']) >= 4.5);
    assert.ok(contrast(theme['--club-accent'], mode === 'dark' ? '#1b222a' : '#ffffff') >= 3);
    assert.ok(contrast(theme['--club-outline'], primaryColor) >= 3);
  }
  assert.equal(luminance('#000000'), 0);
  assert.equal(luminance('#ffffff'), 1);
  assert.equal(clubTheme({ primaryColor: 'url(https://invalid)' }, 'dark')['--club-primary'], '#e6e9ed');
});
