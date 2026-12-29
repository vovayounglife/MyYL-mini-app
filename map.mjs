// Карта коду, щоб не читати великі файли цілком. Без залежностей.
//   node map.mjs app.js                   розділи й функції файла з номерами рядків
//   node map.mjs app.js 636-819           те саме лише для цих рядків
//   node map.mjs слово                    де це слово є в коді (рядки обрізано)
//   node map.mjs слово app.js             те саме в одному файлі чи теці
// У файлі понад 3000 рядків без діапазону показує лише розділи.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

const [a, where] = process.argv.slice(2);
if (!a) { console.log("node map.mjs <файл> | <слово> [файл чи тека]"); process.exit(1); }

const span = where && where.match(/^(\d+)-(\d+)$/);
if ((!where || span) && existsSync(a) && statSync(a).isFile()) {
  const all = readFileSync(a, "utf8").split("\n");
  const [from, to] = span ? [+span[1], +span[2]] : [1, all.length];
  const brief = !span && all.length > 3000;
  let n = 0;
  all.forEach((s, i) => {
    if (i + 1 < from || i + 1 > to) return;
    const sec = s.match(/^\s{0,4}(?:\/\*|\/\/|<!--) *[-=─═—]{2,} *(.*?) *[-=─═—]*(?: *(?:\*\/|-->))? *$/) || s.match(/^\/\* {2}(\S.*?) *\*\/$/);
    const fn = s.match(/^ {0,2}(?:export )?(?:default )?(?:async )?function\*? +([\w$]+ *\([^)]*\)?)/) || s.match(/^ {0,2}((?:A|API)\.\w+) *=/) || s.match(/^ {0,2}(?:export )?(?:const|let|class) +([\w$]+) *=? *(?:async *)?(?:\(|\w+ *=>|function|class|\{)/) || s.match(/^(?:export )?(?:const|let|class) +([\w$]+)/);
    if (sec && sec[1]) console.log(`${i + 1}\t## ${sec[1].slice(0, 100)}`);
    else if (fn && !brief) console.log(`${i + 1}\t${fn[1].slice(0, 80)}`);
    else return;
    n++;
  });
  console.log(`${a}: рядків ${all.length}, у карті ${n}${brief ? ". Функції розділу: node map.mjs " + a + " <від>-<до>" : ""}`);
} else {
  // Без файла з даними: там збіги довгі й зайві
  const skip = ["worker/migrations/034_bank_games.sql"];
  let out = "";
  try { out = execFileSync("git", ["grep", "-nIF", "--untracked", "-e", a, "--", where || ".", ...(where ? [] : skip.map((p) => `:!${p}`))], { encoding: "utf8", maxBuffer: 1 << 28 }); }
  catch (e) { if (e.status !== 1) throw e; }
  const hits = out.split("\n").filter(Boolean);
  for (const h of hits.slice(0, 60)) {
    const [, file, line, text] = h.match(/^(.*?):(\d+):(.*)$/);
    const at = Math.max(0, text.indexOf(a) - 60);
    console.log(`${file}:${line}\t${at ? "…" : ""}${text.slice(at, at + 160).trim()}`);
  }
  console.log(hits.length > 60 ? `Показано 60 із ${hits.length}: додай файл або довше слово` : `Збігів: ${hits.length}`);
}
