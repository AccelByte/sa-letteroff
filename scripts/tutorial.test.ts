import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderTutorial, repositoryUrl, resolveLink, slug } from './tutorial';

const REPO = 'https://bitbucket.org/example/letteroff';

describe('tutorial page', () => {
  it('reads the repository URL from package.json', () => {
    expect(repositoryUrl('{"repository":{"url":"https://bitbucket.org/a/b.git"}}')).toBe('https://bitbucket.org/a/b');
    expect(repositoryUrl('{"repository":"git+https://github.com/a/b.git"}')).toBe('https://github.com/a/b');
    expect(repositoryUrl('{}')).toBeNull();
  });

  it('turns links relative to docs/ into links into the repository', () => {
    expect(resolveLink('../src/net/ags/auth.ts', REPO)).toBe(`${REPO}/src/main/src/net/ags/auth.ts`);
    expect(resolveLink('ags-setup.md#lobby', REPO)).toBe(`${REPO}/src/main/docs/ags-setup.md#lobby`);
    expect(resolveLink('../src/x.ts', 'https://github.com/a/b')).toBe('https://github.com/a/b/blob/main/src/x.ts');
    expect(resolveLink('tutorial-images/a.png', REPO)).toBe('images/a.png');
    expect(resolveLink('https://accelbyte.io', REPO)).toBe('https://accelbyte.io');
    expect(resolveLink('#top', REPO)).toBe('#top');
  });

  it('makes heading ids like GitHub and Bitbucket do', () => {
    expect(slug('4.1 Create a public IAM client')).toBe('41-create-a-public-iam-client');
    expect(slug('Save <code>matches</code> &amp; rank')).toBe('save-matches-rank');
  });

  it('renders headings, figures, code blocks and the table of contents', () => {
    const { html, images } = renderTutorial(
      `# Title here

## 1. First

Text with a [file](../src/a.ts).

![A caption](tutorial-images/pic.png)

\`\`\`ts
const a = 1 < 2;
\`\`\`

| A | B |
|---|---|
| 1 | 2 |
`,
      REPO,
    );
    expect(html).toContain('<h1>Title here</h1>');
    expect(html).toContain('<h2 id="1-first">');
    expect(html).toContain('<li class="d2"><a href="#1-first">1. First</a></li>');
    expect(html).toContain(`href="${REPO}/src/main/src/a.ts"`);
    expect(html).toContain('<figcaption>A caption</figcaption>');
    expect(html).toContain('const a = 1 &#60; 2;');
    expect(html).toContain('<div class="table"><table>');
    expect(images).toEqual(['pic.png']);
  });

  it('only uses images that exist in docs/tutorial-images', () => {
    const { images } = renderTutorial(readFileSync('docs/tutorial.md', 'utf8'), REPO);
    expect(images.length).toBeGreaterThan(0);
    for (const name of images) expect(existsSync(`docs/tutorial-images/${name}`), name).toBe(true);
  });
});
