// Runs a sports team's WhatsApp group: game reminders, monthly fees and fines.
// Times are Somalia time. Data is one JSON file, keyed by group.
import fs from 'fs';
import path from 'path';

const TIME_ZONE = 'Africa/Mogadishu';
const DAYS = ['axad', 'isniin', 'talaado', 'arbaco', 'khamiis', 'jimco', 'sabti'];
const DEFAULT_GAMES = [
  { day: 'isniin', time: '18:20', place: 'Gaxsha Stadium', reminderHours: 8 },
  { day: 'talaado', time: '15:30', place: 'Gaxsha Stadium', reminderHours: 8 },
];

const HELP = `HUYHUYDA AI - amarada kooxda

Qof walba:
!xeer - akhri xeerarka rasmiga ah ee kooxda
!xaalad - yaa lacag iyo ganaax lagu leeyahay
!kulamo - jadwalka ciyaaraha

Admin keliya:
!kulan jimco 16:00 Garoonka - ciyaar toddobaadle ah
!kulan 2027-01-15 16:00 Garoonka - ciyaar hal mar ah
!tirtir 1 - tirtir ciyaarta lambarkeeda
!lacag 10 5 - $10 bishii, xasuusi maalinta 5aad
!bixiyay @qof - lacagta bishan wuu bixiyay
!ganaax @qof 5 daahitaan - ganaax u qor
!ganaaxbixiyay @qof - ganaaxa wuu bixiyay
!reeb @qof - lacagta bisha ka reeb (mar kale qor si loogu soo celiyo)`;

const RULES = `XEERARKA KOOBADA HUYHUYDA

1. Qalad / Xaalad Ganaaxa Rasmiga Ah
Tallaabo Dheeraad Ah

2. Dagaal iyo gacan-qaad (feer ama dharbaaxo)
Ganaax: $5.00
Ka saarid degdeg ah oo kulanka ah
Ganaax labanlaab ah haddii la celiyo

3. Muranka garsooraha
Ganaax: $3.00
Ka saarid ku-meel-gaar ah (10 daqiiqo ama kulan)

4. Maqnaansho ogeysiis la'aan (No-show)
Ganaax: $3.00
Haddii ay soo noqoto, waxaa laga qaadaa ganaax labanlaab ah

5. Anshax-xumo guud
Ganaax: $3.00
Digniin rasmi ah ama ganaax dheeraad ah haddii la sii wado

6. Daahitaanka lacagta bisha / garoonka
Ganaax: $2.00
Lama saarayo safka rasmiga ah ilaa la bixiyo`;

export function clock(now = new Date()) {
  const s = now.toLocaleString('sv-SE', { timeZone: TIME_ZONE }); // YYYY-MM-DD HH:MM:SS
  const date = s.slice(0, 10);
  const [hour, minute] = s.slice(11, 16).split(':').map(Number);
  return {
    date,
    month: date.slice(0, 7),
    dayOfMonth: Number(date.slice(8)),
    weekday: DAYS[new Date(`${date}T00:00:00Z`).getUTCDay()],
    minutes: hour * 60 + minute,
  };
}

const mention = (id) => `@${id.split('@')[0]}`;
const matches = (member, jid) => [member.id, member.lid, member.phoneNumber].includes(jid);

export function createTeam(dir) {
  const file = path.join(dir, 'groups.json');
  const groups = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};

  const save = () => {
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(groups));
    fs.renameSync(`${file}.tmp`, file);
  };
  const blank = () => ({ games: [], nextId: 1, fee: null, paid: {}, fines: [], exempt: [], sent: [] });

  const gameLine = (g) => `${g.id ? `${g.id}. ` : ''}${g.date || g.day} ${g.time} ${g.place}`.trim();

  // Who still owes this month's fee or a fine.
  function debts(group, members, month) {
    const lines = [];
    const ids = new Set();
    if (group.fee) {
      const paid = group.paid[month] || [];
      const unpaid = members.map((m) => m.id).filter((id) => !paid.includes(id) && !group.exempt.includes(id));
      if (unpaid.length) {
        lines.push(`Lacagta bisha ($${group.fee.amount}) ma bixin: ${unpaid.map(mention).join(' ')}`);
        unpaid.forEach((id) => ids.add(id));
      }
    }
    for (const fine of group.fines) {
      lines.push(`Ganaax: ${mention(fine.who)} $${fine.amount} ${fine.reason}`.trim());
      ids.add(fine.who);
    }
    return { text: lines.join('\n'), mentions: [...ids] };
  }

  return {
    // A group is managed once an admin has set up a game, a fee or a fine.
    manages(jid) {
      const group = groups[jid];
      return Boolean(group && (group.games.length || group.fee || group.fines.length));
    },

    // Returns the message to send back. `members` come from the group metadata.
    command({ jid, text, isAdmin, members, mentioned, now }) {
      const [name, ...args] = text.trim().split(/\s+/);
      const command = name.toLowerCase();
      const group = groups[jid] || blank();
      const { month, date } = clock(now);
      const done = (reply) => {
        groups[jid] = group;
        save();
        return { text: reply };
      };

      if (command === '!caawin') return { text: HELP };
      if (command === '!xeer') return { text: RULES };
      if (command === '!kulamo') {
        const customGames = group.games.filter(
          (g) => !DEFAULT_GAMES.some((defaultGame) => g.day === defaultGame.day && g.time === defaultGame.time),
        );
        const games = [...DEFAULT_GAMES, ...customGames].filter((g) => !g.date || g.date >= date);
        return { text: games.length ? games.map(gameLine).join('\n') : 'Ciyaar lama qorin.' };
      }
      if (command === '!xaalad') {
        const owed = debts(group, members, month);
        return owed.text ? owed : { text: 'Wax lagu leeyahay ma jiro.' };
      }

      const known = ['!kulan', '!tirtir', '!lacag', '!bixiyay', '!ganaax', '!ganaaxbixiyay', '!reeb'];
      if (!known.includes(command)) return { text: 'Amarkaas ma aqaan. Qor !caawin' };
      if (!isAdmin) return { text: 'Amarkan admin-ka group-ka keliya ayaa qori kara.' };

      if (command === '!kulan') {
        const [when = '', time = '', ...place] = args;
        const day = when.toLowerCase();
        const isDate = /^\d{4}-\d{2}-\d{2}$/.test(when) && !Number.isNaN(Date.parse(when));
        if ((!DAYS.includes(day) && !isDate) || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) {
          return { text: 'Sidan u qor: !kulan jimco 16:00 Garoonka' };
        }
        const game = { id: group.nextId++, time: time.padStart(5, '0'), place: place.join(' ') };
        group.games.push(isDate ? { ...game, date: when } : { ...game, day });
        return done(`Waa la qoray: ${gameLine(group.games.at(-1))}`);
      }
      if (command === '!tirtir') {
        const index = group.games.findIndex((g) => g.id === Number(args[0]));
        if (index < 0) return { text: 'Lambarkaas ma jiro. Qor !kulamo' };
        group.games.splice(index, 1);
        return done('Waa la tirtiray.');
      }
      if (command === '!lacag') {
        const amount = Number(args[0]);
        const day = Number(args[1]);
        if (!(amount > 0) || !Number.isInteger(day) || day < 1 || day > 21) {
          return { text: 'Sidan u qor: !lacag 10 5 (maalinta 1 ilaa 21)' };
        }
        group.fee = { amount, day };
        return done(`Lacagta bishii waa $${amount}. Waxaan xasuusin doonaa maalinta ${day} ee bil kasta.`);
      }

      const people = mentioned
        .map((jidOf) => members.find((m) => matches(m, jidOf))?.id)
        .filter(Boolean);
      if (!people.length) return { text: 'Qofka @ ku xus (tag).' };
      const names = people.map(mention).join(' ');
      let reply;

      if (command === '!bixiyay') {
        group.paid[month] = [...new Set([...(group.paid[month] || []), ...people])];
        reply = `Waa la diiwaan geliyay: ${names} lacagta bisha wuu bixiyay.`;
      } else if (command === '!reeb') {
        const back = people.filter((id) => group.exempt.includes(id));
        group.exempt = [...group.exempt, ...people].filter((id) => !back.includes(id));
        reply = back.length ? `Waa lagu soo celiyay: ${names}` : `Lacagta bisha waa laga reebay: ${names}`;
      } else if (command === '!ganaax') {
        const rest = args.filter((a) => !a.startsWith('@'));
        const amount = Number(rest[0]?.replace('$', ''));
        if (!(amount > 0)) return { text: 'Sidan u qor: !ganaax @qof 5 daahitaan' };
        const reason = rest.slice(1).join(' ');
        group.fines.push(...people.map((who) => ({ who, amount, reason })));
        reply = `Ganaax $${amount}: ${names} ${reason}`.trim();
      } else {
        group.fines = group.fines.filter((f) => !people.includes(f.who));
        reply = `Ganaaxa waa laga saaray: ${names}`;
      }
      return { ...done(reply), mentions: people };
    },

    // Sends every reminder that is due and not sent yet. Safe to call each minute.
    async remind({ send, membersOf, groupsOf, now }) {
      const t = clock(now);
      const jids = new Set(Object.keys(groups));
      try {
        for (const jid of await groupsOf()) jids.add(jid);
      } catch (err) {
        console.error('Group discovery error:', err.message);
      }

      for (const jid of jids) {
        const group = groups[jid] || blank();
        const due = [];
        const customGames = group.games.filter(
          (g) => !DEFAULT_GAMES.some((defaultGame) => g.day === defaultGame.day && g.time === defaultGame.time),
        );
        for (const g of [...DEFAULT_GAMES, ...customGames]) {
          if (g.date ? g.date !== t.date : g.day !== t.weekday) continue;
          const [hour, minute] = g.time.split(':').map(Number);
          const start = hour * 60 + minute;
          if (t.minutes >= start) continue;
          if (g.reminderHours) {
            if (t.minutes < start - g.reminderHours * 60) continue;
            due.push({ key: `${t.date} game ${g.day} ${g.time}`, game: g });
            continue;
          }
          const soon = t.minutes >= start - 120;
          if (!soon && t.minutes < 9 * 60) continue;
          const key = `${t.date} game ${g.id} ${soon ? 'soon' : 'day'}`;
          due.push({ key, game: g });
        }
        const feeDay = group.fee && [group.fee.day, group.fee.day + 7].includes(t.dayOfMonth);
        if (feeDay && t.minutes >= 9 * 60) due.push({ key: `${t.date} fee` });

        for (const { key, game } of due) {
          if (group.sent.includes(key)) continue;
          try {
            const members = await membersOf(jid);
            if (game) {
              await send(jid, {
                text: `Xasuusin: maanta ciyaar ${game.time} ${game.place}`.trim(),
                mentions: members.map((m) => m.id),
              });
            } else {
              const owed = debts(group, members, t.month);
              if (owed.text) await send(jid, { ...owed, text: `Xasuusinta lacagta\n${owed.text}` });
            }
            group.sent = [...group.sent, key].slice(-100);
            groups[jid] = group;
            save();
          } catch (err) {
            console.error('Reminder error:', err.message);
          }
        }
      }
    },
  };
}
