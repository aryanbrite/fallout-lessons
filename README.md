# Fallout Lessons

A lesson player. Every lesson is a markdown file in this repo. The left pane renders the lesson, the right pane is a code editor, and Python actually runs in the browser, so `Run` shows real output and `Submit` really checks the student's code.

There is no server and no database. The whole thing is static files, so it deploys anywhere that can serve a folder.

- Live: https://fallout-lessons.vercel.app
- Python: [Pyodide](https://pyodide.org) 0.27.7, loaded from jsDelivr on the first run, then cached by the browser.
- Look: colours, type and component shapes are taken from [hackclub/fallout](https://github.com/hackclub/fallout) (`app/frontend/styles/application.css`, `components/shared/Button.tsx`).

---

## Run it locally

You need Node 18 or newer. There are no dependencies to install.

```bash
npm run dev
```

That builds the site into `dist/` and serves it at <http://localhost:3000>. Change a lesson, run `npm run build` again (or just re-run `npm run dev`), reload the page.

| Command | What it does |
| --- | --- |
| `npm run build` | Reads `content/`, validates every lesson, writes `dist/` |
| `npm run serve` | Serves the existing `dist/` on port 3000 |
| `npm run dev` | Build, then serve |

The build fails loudly if a lesson is malformed, so a broken lesson can never reach a deploy. It prints one line per lesson and a warning list for anything worth a second look.

---

## What is in here

```
content/
  course.json            course title, short tag and description
  lessons/
    01-print-and-run.md  one file per lesson, numbered in the order students meet them
    02-names-and-functions.md
    ...
public/
  index.html             the player shell: lesson pane, editor, output
  css/app.css            Fallout's palette, type and component shapes
  js/app.js              lesson loading, editor, Run and Submit
  js/pyworker.js         Python, in a web worker
  js/frontmatter.js      the front matter parser (shared with the build)
  js/highlight.js        Python syntax highlighting for the editor
  vendor/marked.min.js   markdown renderer
  assets/fonts/          Hells Bells and Outfit, both taken from the Fallout repo
scripts/
  build.mjs              reads content/, validates, writes dist/
  serve.mjs              a static server for local preview
```

`dist/` is generated. Never edit it; the build deletes it every time.

---

## Add a lesson

1. **Create the file.** Copy an existing lesson in `content/lessons/` and rename it. Start the name with a number so the folder reads in order: `05-dictionaries.md`. The number in the file name is not what orders the course (that is `order:`), it just keeps the folder tidy.
2. **Write the front matter.** The block between the two `---` lines at the top of the file. `title` and `order` are the only required fields.
3. **Write the body** in markdown, below the front matter.
4. **Run `npm run build`.** If it prints an error, the message names the file and the field.
5. **Open the lesson** at `/#/lesson/<slug>` and press `Run`, then `Submit`, to check that it grades the way you meant.

That is the whole workflow. No registration, no CMS, no index to update by hand: the build finds every `.md` file in `content/lessons/`.

---

## Front matter, field by field

```yaml
---
title: Lists and loops        # required
order: 3                      # required
slug: lists-and-loops         # optional
minutes: 10                   # optional
tags: [basics, loops]         # optional
hero:
  line: "One name, many things, and a loop that walks them"
  image: /assets/hero/lists.svg
  alt: "A list drawn as three boxes"
stdin:
  - Aryan
starter: |
  inventory = ["rope", "torch"]
solution: |
  inventory = ["rope", "torch", "map"]
checks:
  - name: The inventory has a map in it
    kind: python
    code: |
      assert "map" in inventory, "add \"map\" to the inventory list"
---
```

| Field | Required | What it does |
| --- | --- | --- |
| `title` | yes | The lesson heading, and the name in the lesson list. |
| `order` | yes | A number. The course is sorted by it, lowest first. Two lessons cannot share a number; the build stops if they do. |
| `slug` | no | The URL fragment, `/#/lesson/<slug>`. Defaults to the file name without its number: `03-lists-and-loops.md` becomes `lists-and-loops`. Must be unique. |
| `minutes` | no | A rough time to finish. Kept in the build output for menus; the player does not show it yet. |
| `tags` | no | A list of short labels. Kept in the build output; not shown in the player yet. |
| `hero.line` | no | The big line in the dark band at the top of the lesson. If there is no hero block, the band is not shown. |
| `hero.image` | no | Path to an image, `/assets/...`. Without it the band shows the lesson number as a badge. |
| `hero.alt` | no | Alt text for `hero.image`. |
| `stdin` | no | Lines of text handed to `input()`, in order. See [input()](#input). |
| `starter` | no | The code the editor opens with. Without it the editor opens empty. |
| `solution` | no | What the `Solution` button shows. Without it the button says the lesson has no solution. |
| `checks` | no | The list `Submit` runs. Without it `Submit` refuses and tells the student to use `Run`, rather than pretending to grade. |

### Writing code inside front matter

`starter`, `solution` and a check's `code` are block scalars: the `|` after the colon means "everything indented below is literal text". Keep the code indented by two more spaces than the field name.

```yaml
starter: |
  def greet(name):
      return "Hello, " + name + "!"
```

The body of the lesson, below the front matter, is ordinary markdown and has none of these indentation rules.

---

## Checks: how Submit decides

Every entry in `checks` is one thing that must be true. They run in order, each shows its own pass or fail, and the lesson passes only when all of them pass.

Three kinds, and no others:

### `python`

Runs Python assertions in the student's own namespace, after their code. They can call the student's functions and read their variables.

```yaml
checks:
  - name: greet() works for any name
    kind: python
    code: |
      assert greet("Aryan") == "Hello, Aryan!", "greet('Aryan') should return 'Hello, Aryan!'"
      assert greet("Katie") == "Hello, Katie!", "greet() should use the name it is given"
```

- Always write the message after the comma. A bare `assert` fails with "assertion failed" and teaches nobody anything.
- Test with values that are not the student's own, or they can hard-code the answer and still pass.
- Exceptions count as a fail, and the traceback is shown to the student.

### `output_contains`

Passes when the program's printed output contains this text.

```yaml
  - name: It prints the greeting
    kind: output_contains
    value: "Hello, Fallout!"
```

### `output_equals`

Passes when the whole printed output matches, ignoring trailing spaces and trailing blank lines.

```yaml
  - name: It prints that one line and nothing else
    kind: output_equals
    value: "Hello, Fallout!"
```

`output_*` checks look at what was printed, not at variables. To check a value, use a `python` check.

### input()

A program that calls `input()` needs lines to read. Declare them in `stdin`, in order:

```yaml
stdin:
  - Aryan
  - yes
```

If the program asks for more input than the lesson supplies, it stops with `EOFError` and a message saying the lesson has no more typed input. This is deliberate: a lesson has to run the same way every time, so there is no live typing during `Run` or `Submit`.

---

## Writing the body

Ordinary GitHub-flavoured markdown: headings, paragraphs, lists, tables, links, images, `inline code`, fenced code blocks with triple backticks, and blockquotes.

Two things are specific to this player:

**Section headings use `##`.** The `#` level is the lesson title, which comes from the front matter. Start sections at `##`.

**Button chips.** `[[Run]]`, `[[Submit|gold]]`, `[[Solution|pale]]` render as small bordered chips, so the prose can point at the actual buttons the student is looking at. `gold` and `pale` are optional and match the Submit and Solution buttons.

```markdown
1. Press [[Run]] and look at the output.
2. When the greeting is right, press [[Submit|gold]].
```

**Callouts** are blockquotes. They render as a yellow note:

```markdown
> If you forget the closing quote, Python stops with a `SyntaxError`.
```

### What a good lesson does

This is the shape the shipped lessons follow, and the bar for a new one:

1. **Open with what the student is about to be able to do.** One paragraph, no throat-clearing.
2. **Explain the one idea the lesson turns on.** One idea per lesson. If you need two, you have two lessons.
3. **Show the code before the assignment.** A short snippet they can read, separate from the code they must write.
4. **Number the assignment steps.** Each step is one action, in the order they should do it. Name the button they press with a chip.
5. **Say what success looks like.** "You should see one line where the troll survives and one where it falls."
6. **Put the trap in a callout.** The mistake you know they will make, and what Python will say when they make it.

### Rules a lesson must follow

- `title` and `order` are present, and the order is unique.
- Every `checks` entry has a `name` and a message on every `assert`.
- At least one check tests something the student could not have hard-coded.
- `starter` runs without crashing. A lesson that opens with a traceback teaches the wrong first lesson.
- `solution` passes every check in the lesson. Check this by hand before you ship it.
- If the body mentions `input()`, `stdin` supplies the lines.
- The body starts at `##`. No `#` heading inside the body.

---

## How Run and Submit work

Both run in a web worker, so a runaway loop never freezes the page.

1. The first `Run` downloads Pyodide (about 10 MB) and starts Python. It takes a few seconds; the output panel says so.
2. `Run` executes the editor's code with `stdout` captured, and prints what the program printed, plus any traceback.
3. `Submit` runs the same code once, then runs each check against the same namespace, and reports every check separately.
4. `Run` is stopped after 20 seconds and `Submit` after 30. On a timeout Python is restarted, because a hung worker cannot be interrupted any other way.
5. Student code and passed lessons are kept in `localStorage` per browser. Nothing is sent anywhere.

There is no hidden answer key beyond the lesson's own `checks`, and no partial credit: a check passes when its assertion holds, and the message the student sees is the real one Python raised.

---

## The player

| Control | What it does |
| --- | --- |
| `Submit` | Runs the code, then the lesson's checks. Becomes `Resubmit` once the lesson has been submitted. |
| `Run` | Runs the code and shows output. No checks. |
| `Solution` | Shows the lesson's solution in the output panel. It does not touch the editor. |
| Bookmark | Marks the lesson for yourself. Stored in the browser. |
| Share | Copies a direct link to the lesson. |
| Layout | Splits, then lesson only, then code only. |
| Reset | Clears this lesson's code, progress and submitted state. |
| Arrow (top right) | Next lesson. |

Keyboard: `Cmd/Ctrl + Enter` runs, `Cmd/Ctrl + Shift + Enter` submits, `Tab` indents, `Shift + Tab` outdents, `Esc` closes the lesson list.

The gear in the code pane changes editor font size and tab width.

---

## Inside the piko dashboard

This player is built to live inside piko rather than beside it. `public/js/bridge.js` is the only place that knows the difference, and it has two adapters with the same shape:

| | `local` (the demo) | `piko` (embedded) |
| --- | --- | --- |
| Progress | `localStorage` in this browser | piko's `LessonProgress` |
| XP, level, streak | not awarded, not shown | piko's `XpEvent` and streak tables |
| Submit on a code lesson | the lesson's own `checks` | piko's judge, through `/problems/<slug>/submit` |
| Submissions page | nothing to list | piko's `Submission` rows |
| Who moves the star | this page, from its own store | piko's `Enrollment.current_lesson` |

### Embedding it

Open the player with `?embed=1`. That drops the wood, the header and the outer frame, so it fills a dashboard panel, and it starts listening for its state:

```js
iframe.contentWindow.postMessage(
  {
    type: 'piko:init',
    state: {
      track: 'python',                    // track slug
      csrfToken: '...',                   // piko's session CSRF token
      completedLessons: ['print-and-run'],// lesson slugs this user has finished
      currentLesson: 'names-and-functions',// the lesson to open
      xp: 240, level: 4, streakDays: 6      // only for display; piko stays the source
    }
  },
  origin
);
```

The player answers with `{ type: 'piko:ready' }`, then after each pass:

```js
{ type: 'piko:lesson-complete', event: { trackSlug, unitSlug, lessonSlug, ok, source: 'piko' } }
```

and after a code submission `{ type: 'piko:submission', event: { problemSlug, payload } }`. The dashboard uses those to redraw the star and the HUD; it does not need to poll.

If no state arrives within 1.8 seconds the player falls back to the `local` adapter, so the same build still works as a standalone demo.

### The two writes, and nothing else

Both come from piko's own routes, with the session cookie and `X-CSRF-Token`:

- **`POST /learn/<track>/<unit>/<lesson>/complete`** for a reading or quiz lesson. Piko writes `LessonProgress`, awards XP through `progress.award_xp(reason='lesson', ref=lesson.id)`, touches the streak, and advances `Enrollment.current_lesson`. The player sends the form post and reads the redirect; it never computes XP.
- **`POST /problems/<slug>/submit`** with `{ "language": "python", "source": "..." }` for a code lesson that has a `problem` in its front matter. Piko's judge runs the hidden tests and returns `{ submission_id, status, verdict }`, and that row is what the submissions page lists.

A lesson is only marked done here after piko has recorded it. In the embedded player the lesson's own `checks` are a pre-check that says "this will probably pass", and the judge's verdict is the grade.

### Front matter for the embed

Two optional fields connect a lesson to piko; without them the player runs in local mode:

```yaml
track: python          # the track slug in piko
problem: two-sum       # optional: the piko problem this lesson submits to
```

The unit's piko slug comes from `unitSlug`, or from the `unitTitle` slugified (`"Names and input"` → `names-and-input`).

### What cannot work in a browser-only build

Said plainly, because the demo cannot do these and should not pretend to:

- XP, levels, streaks and streak freezes. They are server tables, awarded inside `award_xp`.
- The submissions page, submission history, verdicts and per-test results.
- Hidden tests, time limits and server-side judging. The browser build grades only with the checks written in the markdown.
- Per-user progress across devices, and `Enrollment` state.
- Access rules: `may_see`, unit prerequisites, classroom and plan gating.
- Anti-cheat: source fingerprints, duplicate-submission caching, rate limits.

---

## Deploy

Vercel serves it as a plain static site; `vercel.json` sets the build command and the output folder, so a deploy is just the repo.

```bash
vercel --prod
```

Or connect the repo in Vercel and deploy on every push to `main`. Nothing needs environment variables.

Any static host works the same way: run `npm run build` and serve `dist/`.

---

## Troubleshooting

**"The lesson index is missing."** You are serving the folder without building it. Run `npm run build`, then serve `dist/`, not the repo root.

**Python takes forever to start.** The first load pulls Pyodide from the CDN. After that the browser caches it. If the CDN is blocked, the output panel says Python could not start.

**A lesson shows "no checks".** Its front matter has no `checks:` list, so there is nothing to grade. Add checks or use `Run`.

**The build says `order 3 is already used`.** Two lessons share an `order`. Change one.
