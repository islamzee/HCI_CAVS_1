# Builds Implementation/User_Guide/User_Guide.pdf from User_Guide.md. Author: Zeenat Islam
# pip install markdown; python3 make_user_guide_pdf.py ../../../Implementation/User_Guide/User_Guide.md /tmp/guide.html https://github.com/islamzee/HCI_CAVS_1
# then: "Google Chrome" --headless=new --no-pdf-header-footer --print-to-pdf=../../../Implementation/User_Guide/User_Guide.pdf file:///tmp/guide.html
"""User guide Markdown -> print HTML (then Chrome prints it to PDF).
usage: PYTHONPATH=py2 python3 md2pdf.py IN.md OUT.html REPO_URL_BASE
Relative links to other repo files become GitHub links; images stay relative to IN.md's folder.
"""
import os, re, sys
import markdown

src, out, gh = sys.argv[1], sys.argv[2], sys.argv[3].rstrip("/")
md = open(src, encoding="utf-8").read()
rel_dir = "Implementation/User_Guide"   # folder of the guide inside the repo


def fix_link(m):
    text, target = m.group(1), m.group(2)
    if m.group(0).startswith("!") or target.startswith(("http", "#", "mailto:")):
        return m.group(0)
    path, _, frag = target.partition("#")
    full = os.path.normpath(os.path.join(rel_dir, path))
    return f"[{text}]({gh}/blob/main/{full}{'#' + frag if frag else ''})"


md = re.sub(r"!?\[([^\]]*)\]\(([^)]+)\)", fix_link, md)
body = markdown.markdown(md, extensions=["tables", "fenced_code", "toc", "sane_lists"])
# sections run on (a new page per section left pages mostly blank); headings stay with their first paragraph
# the contents list (right under the title) goes in columns so the Home picture still fits on page 1
body = body.replace("<p><strong>Contents</strong></p>\n<ol>", '<p class="toch"><strong>Contents</strong></p>\n<ol class="toc">')
body = body.replace('<img alt="The Home page"', '<img class="hero" alt="The Home page"', 1)
# a bold-only line ("**What it does not do**") works as a small heading: keep it with what follows
body = re.sub(r"<p>(<strong>[^<]*</strong>)</p>", r'<p class="keep">\1</p>', body)

CSS = """
@page { size: Letter; margin: 16mm 15mm 16mm 15mm;
  @bottom-center { content: "Page " counter(page) " of " counter(pages); font: 9pt "Inter", -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #5b6573; } }
:root { --ink:#1d2430; --mute:#5b6573; --rule:#d9dee5; --brand:#5d1725; --acc:#2f6fdb; --bg2:#f3f5f8; }
html { font: 10.5pt/1.5 "Inter", -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: var(--ink); }
body { margin: 0; }
/* title block like a paper: centred title, the team, then the members' full names */
h1 { font: 700 26pt/1.2 Georgia, "Times New Roman", serif; text-align: center; margin: 6pt 0 10pt; color: var(--brand); }
h1 + p { text-align: center; color: var(--ink); font-size: 11.5pt; line-height: 1.6; margin: 0 0 16pt; padding-bottom: 12pt;
         border-bottom: 1px solid var(--rule); }
h1 + p em { font-style: normal; color: var(--mute); font-size: 10.5pt; }   /* course line */
h1 + p strong { display: inline-block; font-size: 13pt; font-weight: 650; color: var(--brand); margin-bottom: 3pt; }
h2 { font-size: 15.5pt; color: var(--brand); border-bottom: 2px solid var(--brand); padding-bottom: 3pt;
     margin: 18pt 0 8pt; break-after: avoid; }
h3 { font-size: 12pt; margin: 14pt 0 4pt; break-after: avoid; }
p, li { orphans: 3; widows: 3; text-align: justify; hyphens: auto; }   /* justified body text; the title block stays centred */
h2 + p, h3 + p { break-after: avoid; }   /* keep a heading, its first line and its picture together */
a { color: var(--acc); text-decoration: none; }
img { display: block; box-sizing: border-box; max-width: 100%; max-height: 165mm; margin: 6pt auto 10pt; border: 1px solid var(--rule);
      border-radius: 4px; break-inside: avoid; }
table { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 9.5pt; break-inside: auto; }
th, td { text-align: left; vertical-align: top; padding: 4pt 6pt; border-bottom: 1px solid var(--rule); }
th { background: var(--bg2); font-weight: 650; }
tr { break-inside: avoid; }
code { font: 9pt "SF Mono", Menlo, Consolas, monospace; background: var(--bg2); padding: 0 2pt; border-radius: 2px; hyphens: none; }
pre { background: var(--bg2); padding: 7pt 9pt; border-radius: 4px; overflow: hidden; break-inside: avoid; }
pre code { background: none; padding: 0; font-size: 8.6pt; line-height: 1.35; }
hr { display: none; }
ul, ol { padding-left: 16pt; }
.toch { margin-bottom: 4pt; }
.toc { columns: 3; column-gap: 18pt; margin: 0 0 14pt; padding: 10pt 12pt 10pt 30pt; background: var(--bg2); border-radius: 4px; }
.toc li { break-inside: avoid; text-align: left; }
img.hero { max-height: 112mm; }
p.keep { break-after: avoid; }
"""
html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>User Guide</title>
<base href="file://{os.path.abspath(os.path.dirname(src))}/"><style>{CSS}</style></head><body>{body}</body></html>"""
open(out, "w", encoding="utf-8").write(html)
print("html written", len(html))
