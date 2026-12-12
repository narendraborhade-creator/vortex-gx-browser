import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyYouTubeRequest,
  extractYouTubeVideoId,
  isYouTubeUrl,
  parseYouTubeVideosFromHtml,
  parseYouTubeWatchMeta,
  renderYouTubeHtml,
} from './youtubeRenderer';

test('isYouTubeUrl recognizes youtube.com, m.youtube.com, and youtu.be only', () => {
  assert.equal(isYouTubeUrl('https://www.youtube.com/'), true);
  assert.equal(isYouTubeUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ'), true);
  assert.equal(isYouTubeUrl('https://youtu.be/dQw4w9WgXcQ'), true);
  assert.equal(isYouTubeUrl('https://notyoutube.com/watch?v=dQw4w9WgXcQ'), false);
  assert.equal(isYouTubeUrl('javascript:alert(1)'), false);
});

test('extractYouTubeVideoId extracts valid 11-char IDs from watch, shorts, embed, and youtu.be', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/9bZkp7q19f0?t=42'), '9bZkp7q19f0');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/shorts/abcdefghijk'), 'abcdefghijk');
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/results?search_query=music'), null);
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=bad'), null);
});

test('classifyYouTubeRequest routes home, search, and watch URLs accurately', () => {
  const home = classifyYouTubeRequest('https://www.youtube.com/');
  assert.equal(home.mode, 'home');
  assert.equal(home.category, 'trending');

  const search = classifyYouTubeRequest('https://www.youtube.com/results?search_query=lofi+beats');
  assert.equal(search.mode, 'search');
  assert.equal(search.query, 'lofi beats');

  const watch = classifyYouTubeRequest('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(watch.mode, 'watch');
  assert.equal(watch.videoId, 'dQw4w9WgXcQ');
});

test('parseYouTubeVideosFromHtml and parseYouTubeWatchMeta parse ytInitialData and playerResponse', () => {
  const sampleHtml = `<!doctype html><html><head><title>Test - YouTube</title></head><body>
    <script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"dQw4w9WgXcQ","title":"Sample Video <Title>","author":"Demo Channel","viewCount":"1250000","shortDescription":"First line\\nSecond line"}};</script>
    <script>var ytInitialData = {"contents":{"twoColumnSearchResultsRenderer":{"primaryContents":{"sectionListRenderer":{"contents":[{"itemSectionRenderer":{"contents":[{"videoRenderer":{"videoId":"9bZkp7q19f0","title":{"runs":[{"text":"Second Clip"}]},"ownerText":{"runs":[{"text":"Creator Two"}]},"shortViewCountText":{"simpleText":"420K views"},"lengthText":{"simpleText":"4:12"},"publishedTimeText":{"simpleText":"2 days ago"}}}]}}]}}}}};</script>
  </body></html>`;

  const videos = parseYouTubeVideosFromHtml(sampleHtml);
  assert.equal(videos.length, 1);
  assert.equal(videos[0].videoId, '9bZkp7q19f0');
  assert.equal(videos[0].title, 'Second Clip');
  assert.equal(videos[0].channel, 'Creator Two');
  assert.equal(videos[0].duration, '4:12');

  const meta = parseYouTubeWatchMeta(sampleHtml, 'dQw4w9WgXcQ');
  assert.equal(meta.title, 'Sample Video <Title>');
  assert.equal(meta.channel, 'Demo Channel');
  assert.equal(meta.views, '1,250,000 views');
  assert.equal(meta.related.length, 1);

  const rendered = renderYouTubeHtml({
    mode: 'watch',
    baseUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    watchMeta: meta,
  });
  assert.match(rendered.html, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  assert.match(rendered.html, /Sample Video &lt;Title&gt;/);
  assert.doesNotMatch(rendered.html, /<Title>/);
});
