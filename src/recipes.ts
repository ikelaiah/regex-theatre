const data = String.raw`Dates~ISO date~^(?<year>\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\d|3[01])$~~2026-09-08~2026-13-40~Capture year, month and day.~Does not check leap years or month lengths.
Dates~24-hour clock~^(?<hour>[01]\d|2[0-3]):(?<minute>[0-5]\d)$~~23:58~25:20~Read hours and minutes.~Excludes seconds.
Dates~UTC timestamp~^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$~~2026-01-01T00:00:00Z~2026-01-01~Recognize UTC timestamps with optional milliseconds.~Checks shape only.
Dates~UTC offset~^[+-](?:0\d|1[0-4]):[0-5]\d$~~+05:30~-25:00~Check a signed time offset.~Some offsets do not represent real zones.
Dates~Unix seconds~^\d{10}$~~1767225600~1767225600000~Recognize ten-digit epoch seconds.~Older timestamps can be shorter.
Network~IPv4 address~^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$~~192.0.2.15~256.0.0.1~Check four decimal octets from zero through 255.~Rejects padded octets.
Network~Full IPv6 address~^(?:[a-f\d]{1,4}:){7}[a-f\d]{1,4}$~i~2001:db8:0:0:0:0:0:1~2001:db8::1~Check eight hexadecimal groups.~Excludes compressed addresses.
Network~DNS label~^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$~i~server-01~-server~Check a single host label of at most 63 characters.~ASCII only.
Network~TCP port~^(?:[1-9]\d{0,3}|[1-5]\d{4}|6[0-4]\d{3}|65[0-4]\d\d|655[0-2]\d|6553[0-5])$~~65535~65536~Check a port from 1 through 65535.~Excludes leading zeros.
Network~MAC address~^(?:[\da-f]{2}:){5}[\da-f]{2}$~i~02:00:5e:10:00:00~ab:cd:ef~Check six hexadecimal byte pairs.~Requires colon separators.
Development~Semantic version core~^(?<major>0|[1-9]\d*)\.(?<minor>0|[1-9]\d*)\.(?<patch>0|[1-9]\d*)$~~1.6.0~01.2.0~Capture three numeric components.~Excludes prerelease and build metadata.
Development~UUID v4~^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$~i~123e4567-e89b-42d3-a456-426614174000~123e4567-e89b-12d3-a456-426614174000~Check version and variant digits.~Does not check randomness.
Development~Environment assignment~^(?<key>[A-Z_][A-Z_0-9]*)=(?<value>.*)$~gm~PORT=8080~2PORT=yes~Split a variable assignment at the first equals sign.~Quotes and comments remain in the value.
Development~Issue ID~\b[A-Z]{2,8}-[1-9]\d*\b~g~Fix APP-42~APP-00~Find project codes with ticket numbers.~Uppercase letters only.
Development~Hex color~^#(?:[\da-f]{3}|[\da-f]{6})$~i~#941e40~#xyz~Check three or six hexadecimal color digits.~Excludes alpha values.
Logs~Level and message~^(?<level>INFO|WARN|ERROR|DEBUG)[ \t]+(?<message>.+)$~gm~ERROR Request failed~TRACE test~Separate severity and message.~Requires a level at the beginning of a line.
Logs~HTTP status~\bHTTP\/[12](?:\.\d)? (?<status>[1-5]\d\d)\b~g~HTTP/1.1 404~HTTP/1.1 700~Capture a response code.~Checks the numeric range only.
Logs~Apache request~"(?<method>GET|POST|PUT|DELETE|PATCH) (?<path>[^ "\r\n]+) HTTP\/[0-9.]+"~g~"GET /home HTTP/1.1"~"GET /home"~Capture a method and request target.~Supports a subset of methods.
Logs~Duration in milliseconds~\b(?<ms>\d+(?:\.\d+)?)ms\b~g~took 42.5ms~took 5s~Read a duration before ms.~No space before the unit.
Logs~Thread tag~^\[(?<thread>[^\]\r\n]+)\]~gm~[worker-2] ready~[] ready~Capture a bracketed thread name.~Stops at the first closing bracket.
Text~Repeated word~\b(?<word>\w+)\s+\k<word>\b~gi~go GO~go home~Find repeated words separated by whitespace.~Uses JavaScript word boundaries.
Text~Extra spaces~[ \t]{2,}~g~one   two~one two~Find runs of spaces or tabs.~Excludes line breaks.
Text~Whitespace-only line~^[ \t]*$~gm~   ~not blank~Find blank lines including empty ones.~Can produce zero-length matches.
Text~Trailing whitespace~[ \t]+$~gm~hello  ~hello~Find whitespace at line ends.~ASCII spaces and tabs only.
Text~Quoted field~"(?<value>[^"\r\n]*)"~g~say "hello"~say hello~Capture text inside double quotes.~Does not handle escapes.
Web~HTTP URL~https?:\/\/[^\s<>"']+~gi~Visit https://example.org/a~ftp://example.org~Find an HTTP or HTTPS link.~May include punctuation. Use a URL parser for validation.
Web~Query parameter~[?&](?<key>[^=&#\s]+)=(?<value>[^&#\s]*)~g~?id=42&sort=asc~?id~Extract keys and raw values.~Does not decode percent escapes.
Web~Email-like address~\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b~gi~dev@example.org~dev@localhost~Find likely email addresses.~For extraction only.
Web~Quoted href~\bhref\s*=\s*"(?<url>[^"]*)"~gi~href="/docs"~href=/docs~Extract double-quoted href values.~Use an HTML parser for general markup.
Web~Route parameter~:(?<param>[A-Za-z_]\w*)~g~/users/:id~/users/17~Find colon-prefixed placeholders.~Assumes a route template.
Files~Filename extension~\.(?<ext>[a-z\d]{1,10})$~i~report.csv~notes~Capture the final extension.~Also matches dotfiles.
Files~Path basename~[^\\/]+$~~/tmp/log.txt~/tmp/~Extract the final path component.~Trailing separators produce no match.
Files~JavaScript source~\.(?:[cm]?js|jsx|tsx?)$~i~view.tsx~style.css~Find JavaScript or TypeScript suffixes.~Excludes source maps.
Files~Numbered backup~^(?<base>.+)\.bak\.(?<index>\d+)$~~app.log.bak.12~app.log.bak~Capture a backup name and sequence number.~Requires a numeric suffix.
Files~Hidden file~^\.[^.\\/][^\\/]*$~~.env~../app~Recognize a dot-prefixed filename.~Checks one component only.
Unicode~Unicode letters~^\p{Letter}+$~u~東京~字3~Accept letters across scripts.~Combining marks need separate handling.
Unicode~Decimal digits~^\p{Decimal_Number}+$~u~٣٤~Ⅲ~Accept decimal digits from any script.~Allows mixed scripts.
Unicode~Possible emoji~\p{Extended_Pictographic}~gu~Hello 🎭~Hello~Find pictographic code points.~One displayed emoji can span several code points.
Unicode~Combining marks~\p{Mark}+~gu~é~é~Find combining marks in decomposed text.~Precomposed letters may look identical.
Unicode~Zero-width characters~[\u200B-\u200D\u2060\uFEFF]~gu~a​b~ab~Find invisible joiners and separators.~Some joiners are essential for script or emoji rendering.`;
export const recipes = data.split("\n").map((line) => {
  const [category, title, pattern, flags, yes, no, description, limit] =
    line.split("~");
  const cost = pattern.startsWith("^")
    ? "Anchored at the start" + (flags.includes("m") ? " of each line." : ".")
    : flags.includes("g")
      ? "Scans for successive matches. Prefer short lines for large inputs."
      : "Searches for the first match. Long near-misses may require retries.";
  return { category, title, pattern, flags, yes, no, description, limit, cost };
});
