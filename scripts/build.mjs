// Reads every lesson markdown file, groups them into units, checks them,
// and writes the built site into dist/.
// Adding a lesson is: drop a new .md file in content/lessons/ and run this.

import { readdir, readFile, mkdir, writeFile, cp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLessonFile } from '../public/js/frontmatter.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const contentDir = path.join(root, 'content');
const lessonsDir = path.join(contentDir, 'lessons');
const publicDir = path.join(root, 'public');
const distDir = path.join(root, 'dist');

const CHECK_KINDS = new Set(['python', 'output_contains', 'output_equals']);

const errors = [];
const warnings = [];

const fail = (message) => errors.push(message);
const warn = (message) => warnings.push(message);

function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function slugFromFile(file) {
  return file
    .replace(/\.md$/, '')
    .replace(/^\d+[-_]?/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function main() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });
  await cp(publicDir, distDir, { recursive: true });

  const course = JSON.parse(await readFile(path.join(contentDir, 'course.json'), 'utf8'));
  if (!course.title) fail('content/course.json needs a "title".');

  const files = (await readdir(lessonsDir)).filter((file) => file.endsWith('.md')).sort();
  if (!files.length) fail('content/lessons/ has no .md files.');

  const lessons = [];
  const seenOrders = new Map();
  const seenSlugs = new Map();

  for (const file of files) {
    const raw = await readFile(path.join(lessonsDir, file), 'utf8');
    const { data, body, hasFrontMatter } = parseLessonFile(raw);
    const where = 'content/lessons/' + file;

    if (!hasFrontMatter) {
      fail(where + ': no front matter. The file must start with --- and end the block with ---.');
      continue;
    }
    if (!data.title || typeof data.title !== 'string') fail(where + ': missing "title".');
    if (typeof data.order !== 'number') fail(where + ': "order" must be a number (1, 2, 3 …).');

    const order = typeof data.order === 'number' ? data.order : 999;
    if (seenOrders.has(order)) fail(where + ': order ' + order + ' is already used by ' + seenOrders.get(order) + '.');
    seenOrders.set(order, where);

    if (data.unit !== undefined && (typeof data.unit !== 'number' || data.unit < 1 || !Number.isInteger(data.unit))) {
      fail(where + ': "unit" must be a whole number, 1 or higher.');
    }
    if (data.unitTitle !== undefined && typeof data.unitTitle !== 'string') {
      fail(where + ': "unitTitle" must be text.');
    }

    const slug = data.slug ? String(data.slug) : slugFromFile(file);
    if (seenSlugs.has(slug)) fail(where + ': slug "' + slug + '" is already used by ' + seenSlugs.get(slug) + '.');
    seenSlugs.set(slug, where);

    if (!body.trim()) warn(where + ': the body is empty.');
    if (!data.starter) warn(where + ': no "starter", so the editor opens empty.');
    if (!data.solution) warn(where + ': no "solution", so the Solution button has nothing to show.');

    const checks = Array.isArray(data.checks) ? data.checks : [];
    if (!checks.length) warn(where + ': no "checks", so Submit has nothing to grade.');
    checks.forEach((check, index) => {
      const label = where + ' check ' + (index + 1);
      if (!check || typeof check !== 'object') {
        fail(label + ': a check must be a map with kind, name and value/code.');
        return;
      }
      if (!check.name) warn(label + ': no "name". Submit will call it "Check ' + (index + 1) + '".');
      const kind = check.kind || 'python';
      if (!CHECK_KINDS.has(kind)) fail(label + ': kind "' + kind + '" is not one of python, output_contains, output_equals.');
      if (kind === 'python' && !check.code) fail(label + ': kind python needs "code" with the assertions.');
      if (kind !== 'python' && (check.value === undefined || check.value === '')) {
        fail(label + ': kind ' + kind + ' needs "value".');
      }
    });

    if (/\binput\s*\(/.test(body) && !data.stdin) {
      warn(where + ': the lesson mentions input() but declares no "stdin" lines, so a run that reads input will stop with EOFError.');
    }

    lessons.push({
      slug,
      file,
      order,
      title: data.title || file,
      unit: typeof data.unit === 'number' ? data.unit : order,
      unitTitle: data.unitTitle || null,
      unitSlug: data.unitSlug ? String(data.unitSlug) : data.unitTitle ? slugify(data.unitTitle) : null,
      track: data.track ? String(data.track) : null,
      problem: data.problem ? String(data.problem) : null,
      minutes: typeof data.minutes === 'number' ? data.minutes : null,
      tags: Array.isArray(data.tags) ? data.tags : [],
    });
  }

  lessons.sort((a, b) => a.order - b.order);
  lessons.forEach((lesson, index) => {
    lesson.number = index + 1;
  });

  // Units: lessons sharing a "unit" number become one stump on the wood.
  const units = [];
  for (const lesson of lessons) {
    let unit = units.find((entry) => entry.number === lesson.unit);
    if (!unit) {
      unit = { number: lesson.unit, title: null, slug: null, lessons: [] };
      units.push(unit);
    }
    unit.lessons.push(lesson.slug);
    if (lesson.unitSlug && !unit.slug) unit.slug = lesson.unitSlug;
    if (lesson.unitTitle) {
      if (!unit.title) unit.title = lesson.unitTitle;
      else if (unit.title !== lesson.unitTitle) {
        fail(
          'unit ' + lesson.unit + ' is called "' + unit.title + '" and "' + lesson.unitTitle +
            '" in different lessons. Every lesson in a unit needs the same "unitTitle".'
        );
      }
    }
  }
  units.sort((a, b) => a.number - b.number);
  for (const unit of units) {
    if (!unit.title) {
      fail('unit ' + unit.number + ' has no "unitTitle". Add it to the first lesson of the unit.');
    }
  }
  units.forEach((unit, index) => {
    unit.position = index + 1;
    unit.slug = unit.slug || slugify(unit.title || 'unit-' + unit.number);
    unit.lessonTitles = unit.lessons.map((slug) => lessons.find((lesson) => lesson.slug === slug).title);
  });

  if (errors.length) {
    console.error('\nBuild stopped. ' + errors.length + ' problem' + (errors.length === 1 ? '' : 's') + ':\n');
    for (const message of errors) console.error('  ✗ ' + message);
    if (warnings.length) {
      console.error('\nAlso worth a look:\n');
      for (const message of warnings) console.error('  ! ' + message);
    }
    console.error('');
    process.exit(1);
  }

  await mkdir(path.join(distDir, 'content', 'lessons'), { recursive: true });
  for (const lesson of lessons) {
    await cp(path.join(lessonsDir, lesson.file), path.join(distDir, 'content', 'lessons', lesson.file));
  }

  const index = {
    generatedAt: new Date().toISOString(),
    course,
    units: units.map(({ number, title, slug, position, lessons: slugs, lessonTitles }) => ({
      number,
      title,
      slug,
      position,
      lessons: slugs,
      lessonTitles,
    })),
    lessons: lessons.map(({ slug, file, title, number, order, unit, unitSlug, track, problem, minutes, tags }) => ({
      slug,
      file,
      title,
      number,
      order,
      unit,
      unitSlug,
      track,
      problem,
      minutes,
      tags,
    })),
  };
  await writeFile(path.join(distDir, 'content', 'index.json'), JSON.stringify(index, null, 2) + '\n');

  console.log(
    '\nBuilt ' + lessons.length + ' lesson' + (lessons.length === 1 ? '' : 's') + ' in ' +
      units.length + ' unit' + (units.length === 1 ? '' : 's') + ' into dist/\n'
  );
  for (const unit of units) {
    console.log('  stump ' + unit.position + ': ' + unit.title);
    for (const slug of unit.lessons) {
      const lesson = lessons.find((entry) => entry.slug === slug);
      console.log('      - ' + lesson.title + '   (' + lesson.file + ')');
    }
  }
  if (warnings.length) {
    console.log('\nWarnings:');
    for (const message of warnings) console.log('  ! ' + message);
  }
  console.log('');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
