# LogLens

Turn a messy error log into a clear summary you can act on.

**[Try the live demo](https://loglens-rouge.vercel.app)**

LogLens finds the errors in a log, groups the repeats, counts them, and sorts them with the most common first. Then it asks an OpenAI model to explain each one in plain English, with a likely cause and a fix to try. You can download the summary as a PDF or a Markdown file.

![LogLens explaining the errors in the sample log](docs/results.png)

## Example

[`examples/sample.log`](examples/sample.log) has 62 lines of mixed messages and stack traces. LogLens reduces them to four problems:

```text
$ python -m loglens examples/sample.log --no-ai
Errors found: 17   Distinct errors: 4

   9x  db.pool could not connect to 10.0.3.12:5432 after 3000ms: connection refused
       first seen on line 2

   5x  TypeError: unsupported format string passed to NoneType.__format__
       first seen on line 3

   2x  TypeError: Cannot read properties of undefined (reading 'email')
       first seen on line 13

   1x  disk.monitor No space left on device: '/var/log/api'
       first seen on line 62
```

Without `--no-ai`, each error also gets an explanation, a likely cause and a suggested fix, as in the screenshot above.

## Set up

You need Python 3.12 or newer and an [OpenAI API key](https://platform.openai.com/api-keys).

```bash
git clone https://github.com/xmaxxxx/loglens.git
cd loglens
python -m venv .venv
source .venv/bin/activate      # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -e .
export OPENAI_API_KEY=...      # Windows PowerShell: $env:OPENAI_API_KEY = "..."
```

## Use the command line

```bash
python -m loglens error.log                # print the summary
python -m loglens error.log -o report.md   # also save it as Markdown
npm run build 2>&1 | python -m loglens -   # read from another command
```

| Option | What it does |
| --- | --- |
| `-o FILE` | Save the summary as Markdown |
| `--no-ai` | Only group and count, with no API calls |
| `--max-groups N` | Explain the N most common errors (default 10) |
| `--model NAME` | Use another OpenAI model (default `gpt-6-luna`) |

## Run the web page

The page is a [Next.js](https://nextjs.org) app in `web/`, styled with Tailwind CSS. Its 3D scene uses three.js and its animations use GSAP. It needs Node.js 20.9 or newer.

Start the Python API in one terminal, with `OPENAI_API_KEY` set:

```bash
python app.py
```

Start the page in a second terminal:

```bash
cd web
npm install
npm run dev
```

Open http://localhost:3000. Your own copy has no daily limit.

## Deploy to Vercel

1. Import the repo in Vercel, or run `vercel`.
2. In the project's **Storage** tab, add an **Upstash Redis** database. It adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` for you.
3. Under **Settings > Environment Variables**, add `OPENAI_API_KEY`.
4. Redeploy so the new variables take effect.

If the key or the database is missing, the site refuses to run analyses rather than run without a limit.

## How the public demo limits cost

- Each visitor gets 3 analyses a day (UTC), counted by a hash of their IP address. Counters expire within a day of last use.
- A log can have up to 200 lines and 40,000 characters.
- Each analysis makes at most 10 API calls, one per distinct error, with short capped answers.
- Logs with no errors, and analyses where the AI service fails, do not count.

People can get around an IP limit, so prepaid OpenAI credit with auto-recharge off is the real spending cap.

## Project layout

| Path | What it holds |
| --- | --- |
| `loglens/` | Reading logs, grouping errors, OpenAI calls, reports, the command line |
| `app.py` | The API the web page calls, with the demo limits |
| `web/` | The Next.js page, the three.js scene and the PDF report |
| `vercel.json` | Runs the page and the API as two services in one Vercel project |

## How grouping works

LogLens strips timestamps and replaces values that change between repeats, such as IDs, IP addresses and durations. It keeps values that tell errors apart, such as HTTP status codes, service ports and quoted names. Python, Java and Node stack traces are read as one error, and JSON log lines are supported.

It finds errors by pattern, so an unusual log format can be missed.

## Privacy

The text of each explained error is sent to OpenAI. LogLens first masks common password, token and API key formats, but it cannot catch everything. Remove private data before you paste a log. LogLens itself does not store logs.

## Run the tests

```bash
pip install -e ".[dev]"
pytest
```

The tests do not call OpenAI. To check the web page, run `npm run lint` and `npm run build` in `web/`.
