import { describe, it, expect } from 'vitest';
import { openApp, setData, blank, sched, ev1, person, workspace, WS_KEY, PASSWORD, html } from '../helpers/app.js';
const FMT = +html.match(/const FMT=(\d+);/)[1];   // the current data format version

const rich = () => blank({ people: [person({ id: 'A', name: 'Granny Rose' })], schedules: [sched({ id: 's1', name: 'Care' })], events: [ev1({ title: 'Doctor visit', desc: 'door code 4711', involved: ['A'], slots: [{ day: 1, start: 600, end: 660, person: 'A' }] })] });
const fresh = (o = {}) => { const a = openApp(o); setData(a, rich()); a.ev('cw().name="Granny care"'); return a; };
async function waitFor(fn, ms = 8000) { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await new Promise(r => setTimeout(r, 25)); } }
const protectDialog = async (a, kind) => { a.toolbar('save').click(); a.click(kind === 'link' ? 'Shareable link' : 'JSON file'); await a.sleep(10); };
const setPw = (a, pw) => { a.q('#xDlg input.pwf').value = pw; };
const tick = a => { a.q('#xDlg input[type=checkbox]').checked = true; };
async function makeLink(a, { pw = PASSWORD, anon = false } = {}) {
  await protectDialog(a, 'link'); setPw(a, pw); if (anon) tick(a); a.click('Create link');
  const ta = await waitFor(() => a.q('#xDlg textarea')); return ta.value;
}
async function makeFile(a, { pw = PASSWORD, anon = false } = {}) {
  await protectDialog(a, 'file'); setPw(a, pw); if (anon) tick(a); a.click('Save file'); await waitFor(() => a.w.__file); return a.w.__file;
}
const footer = a => a.qa('#xDlg .btns button').map(b => b.textContent.trim());
const decrypt = (a, b64) => a.ev(`unseal(unb64u(${JSON.stringify(b64)}),${JSON.stringify(PASSWORD)})`);
const dataOf = link => link.split('#data=e1.')[1];

describe('R-SHARE-01 Links are always password-protected; files are by default', () => {
  it('the Save dialog has no plain (unencrypted) copy of the workspace: besides it, only the calendar export (R-SHARE-09)', () => {
    const a = fresh(); a.toolbar('save').click(); expect(a.dlgButtons()).toEqual(['Browser memory', 'JSON file', 'Shareable link', 'Calendar file (export only)', 'Cancel']);
  });
  it('the link dialog explains the protection and only offers "Create link" and Cancel (no way to skip the password)', async () => {
    const a = fresh(); await protectDialog(a, 'link'); expect(footer(a)).toEqual(['Create link', 'Cancel']); expect(a.dlgText()).toMatch(/always password-protected/);
    expect(a.qa('#xDlg .encsel')).toHaveLength(0); expect(a.dlgText()).not.toMatch(/Unencrypted/);
  });
  it('the file dialog starts on "Encrypted (recommended)" with the password field, and offers "Save file" and Cancel', async () => {
    const a = fresh(); await protectDialog(a, 'file'); expect(footer(a)).toEqual(['Save file', 'Cancel']); expect(a.dlgText()).toMatch(/password-protected \(encrypted on this device\)/);
    expect(a.qa('#xDlg .encsel button.on').map(b => b.textContent)).toEqual(['Encrypted (recommended)']); expect(a.q('#xDlg .plainwarn').hidden).toBe(true);
  });
  it('an empty password is refused, with a hint to type one, let the password manager fill it in or use Suggest one', async () => {
    const a = fresh(); await protectDialog(a, 'file'); setPw(a, '  '); a.click('Save file'); expect(a.q('#xDlg .err').textContent).toBe('Type a password, let your password manager fill it in, or use Suggest one.'); expect(a.w.__file).toBeUndefined();
  });
  it('R-SHARE-09 only three places create a downloadable file: the JSON file export, the statistics CSV and the calendar file', () => {
    expect((html.match(/new Blob\(/g) || []).length).toBe(3); expect(html).toMatch(/async function saveFile[\s\S]*?new Blob/); expect(html).toMatch(/const csv=\(\)=>[^\n]*new Blob/); expect(html).toMatch(/function saveIcs[^\n]*\n[^\n]*new Blob\(\[text\],\{type:'text\/calendar'\}\)/);
  });
  it('an encrypted file never contains the data in the clear (no readable text in the file)', async () => {
    const a = fresh(); const text = await makeFile(a); expect(text).not.toMatch(/Granny|Doctor|4711|Care/);
  });
  it('in a browser without Web Crypto the file dialog only allows the unencrypted choice, which must still be confirmed by the user', async () => {
    const a = openApp({ crypto: false }); a.toolbar('save').click(); a.click('JSON file'); await a.sleep(10);
    const [enc, plain] = a.qa('#xDlg .encsel button'); expect(enc.disabled).toBe(true); expect(enc.title).toContain('Encryption is not available here');
    expect(plain.classList.contains('on')).toBe(true); expect(a.q('#xDlg .plainwarn').hidden).toBe(false); expect(a.w.__file).toBeUndefined();
  });
  it('in a browser without Web Crypto creating a link is refused with an explanation instead of falling back to plain data', () => {
    const a = openApp({ crypto: false }); a.toolbar('save').click(); a.click('Shareable link'); return a.sleep(10).then(() => { expect(a.log.alerts[0]).toContain('Encryption is not available here'); expect(a.w.__clip).toBeUndefined(); expect(a.dlgOpen()).toBe(false); });
  });
});

describe('R-SHARE-02 "Leave out personal details" option', () => {
  it('is an unticked checkbox with an explanation in both the link and the file dialog', async () => {
    const a = fresh(); await protectDialog(a, 'link'); expect(a.q('#xDlg input[type=checkbox]').checked).toBe(false); expect(a.dlgText()).toContain('Leave out personal details'); expect(a.dlgText()).toMatch(/people are renamed|descriptions/i);
  });
  it('ticked: the exported link contains people as Person 1… and no descriptions, but keeps the events', async () => {
    const a = fresh(); const link = await makeLink(a, { anon: true }); const w = await decrypt(a, dataOf(link));
    expect(w.people.map(p => p.name)).toEqual(['Person 1']); expect(w.events[0].desc).toBe(''); expect(w.events[0].title).toBe('Doctor visit'); expect(JSON.stringify(w)).not.toMatch(/Rose|4711/);
  });
  it('ticked: the same applies to files', async () => {
    const a = fresh(); const text = await makeFile(a, { anon: true }); const w = await decrypt(a, JSON.parse(text).data); expect(w.people[0].name).toBe('Person 1'); expect(w.events[0].desc).toBe('');
  });
  it('unticked: everything is included', async () => {
    const a = fresh(); const w = await decrypt(a, dataOf(await makeLink(a))); expect(w.people[0].name).toBe('Granny Rose'); expect(w.events[0].desc).toBe('door code 4711');
  });
  it('the app\'s own data is not altered by an anonymised export', async () => {
    const a = fresh(); await makeFile(a, { anon: true }); expect(a.ev('state.S.people[0].name')).toBe('Granny Rose'); expect(a.ev('state.S.events[0].desc')).toBe('door code 4711');
  });
  it('an anonymised file is not counted as a backup: the workspace stays marked as unsaved', async () => {
    const a = fresh(); await makeFile(a, { anon: true }); expect(a.ev('isDirty()')).toBe(true);
  });
  it('a complete (not anonymised) file does count as a backup', async () => {
    const a = fresh(); await makeFile(a); expect(a.ev('isDirty()')).toBe(false);
  });
});

const suggest = a => a.qa('#xDlg .row button').find(b => b.textContent === 'Suggest one');
const showPw = a => a.qa('#xDlg label.sopt').find(l => l.textContent.trim() === 'Show password').querySelector('input');
describe('R-SHARE-03 Passwords: empty and masked at first, "Suggest one" for a strong one, minimum 20 characters', () => {
  it('the password field starts empty and masked, so the browser\'s password manager can fill it in', async () => {
    for (const kind of ['link', 'file']) { const a = fresh(); await protectDialog(a, kind); const pw = a.q('#xDlg input.pwf'); expect(pw.value).toBe(''); expect(pw.type).toBe('password'); expect(showPw(a).checked).toBe(false); }
  });
  it('"Suggest one" fills in a generated 25-character password in five groups and shows it', async () => {
    const a = fresh(); await protectDialog(a, 'link'); suggest(a).click(); const pw = a.q('#xDlg input.pwf');
    expect(pw.value).toMatch(/^[A-Za-z2-9]{5}(-[A-Za-z2-9]{5}){4}$/); expect(pw.type).toBe('text'); expect(showPw(a).checked).toBe(true);
  });
  it('"Suggest one" again replaces it with another generated password and clears an earlier message', async () => {
    const a = fresh(); await protectDialog(a, 'link'); a.click('Create link'); expect(a.q('#xDlg .err').textContent).not.toBe('');
    suggest(a).click(); const first = a.q('#xDlg input.pwf').value; suggest(a).click(); expect(a.q('#xDlg input.pwf').value).not.toBe(first); expect(a.q('#xDlg .err').textContent).toBe('');
  });
  it('"Show password" switches the field between masked and readable', async () => {
    const a = fresh(); await protectDialog(a, 'file'); const sc = showPw(a), pw = a.q('#xDlg input.pwf');
    sc.checked = true; sc.onchange(); expect(pw.type).toBe('text'); sc.checked = false; sc.onchange(); expect(pw.type).toBe('password');
  });
  it('a suggested password is the one used for the link', async () => {
    const a = fresh(); await protectDialog(a, 'link'); suggest(a).click(); const pw = a.q('#xDlg input.pwf').value; a.click('Create link');
    await waitFor(() => a.q('#xDlg textarea')); expect(a.q('#xDlg p b').textContent).toBe(pw);
  });
  it('a password shorter than 20 characters is refused with a message and the dialog stays open', async () => {
    const a = fresh(); await protectDialog(a, 'link'); setPw(a, 'a'.repeat(19)); a.click('Create link'); expect(a.q('#xDlg .err').textContent).toContain('at least 20 characters'); expect(a.dlgOpen()).toBe(true);
  });
  it('surrounding spaces do not count towards the length', async () => {
    const a = fresh(); await protectDialog(a, 'link'); setPw(a, '   ' + 'a'.repeat(19) + '   '); a.click('Create link'); expect(a.q('#xDlg .err').textContent).toContain('at least 20 characters');
  });
  it('exactly 20 characters is accepted', async () => {
    const a = fresh(); const link = await makeLink(a, { pw: 'p'.repeat(20) }); expect(link).toContain('#data=e1.');
  });
  it('the dialog warns to hand over the password by a different route than the link', async () => {
    const a = fresh(); await protectDialog(a, 'link'); expect(a.dlgText()).toContain('by a different route than the link or file');
  });
  it('after creating a link the dialog shows the password that was used', async () => {
    const a = fresh(); await makeLink(a, { pw: PASSWORD }); expect(a.q('#xDlg p b').textContent).toBe(PASSWORD);
  });
  it('"Copy link" and "Copy password" copy to the clipboard and confirm on the button', async () => {
    const a = fresh(); const link = await makeLink(a); const [copyLink, copyPw] = a.qa('#xDlg .btns button');
    copyLink.click(); await a.sleep(10); expect(a.w.__clip).toBe(link); expect(copyLink.textContent).toBe('Copied ✓');
    copyPw.click(); await a.sleep(10); expect(a.w.__clip).toBe(PASSWORD); expect(copyPw.textContent).toBe('Copied ✓');
  });
  it('the password is also accepted with Unicode characters and when typed with the show-password option', async () => {
    const a = fresh(); const pw = 'Zażółć-gęślą-jaźń-1234567'; const link = await makeLink(a, { pw });
    const b = openApp({ url: 'https://app.test/#data=e1.' + dataOf(link) }); await b.sleep(10); b.q('#xDlg input[type=password]').value = pw; b.q('#xDlg input[type=checkbox]').click(); b.click('Open');
    await waitFor(() => b.toast() === 'Shared schedule loaded'); expect(b.ev('state.S.events[0].title')).toBe('Doctor visit');
  });
});

describe('R-SHARE-05 Shareable links (the data lives in the URL fragment)', () => {
  it('a link is the page address plus #data=e1.<encrypted text>', async () => {
    const a = fresh(); const link = await makeLink(a); expect(link).toMatch(/^https:\/\/app\.test\/#data=e1\.[A-Za-z0-9_-]+$/);
  });
  it('the data is only in the fragment (after #), so it is never sent to a server', async () => {
    const a = fresh({ url: 'https://app.test/planner/?x=1' }); const link = await makeLink(a); expect(link.split('#')[0]).toBe('https://app.test/planner/?x=1'); expect(link.split('#')[0]).not.toMatch(/data=/);
  });
  it('the link contains none of the readable data', async () => {
    const a = fresh(); expect(await makeLink(a)).not.toMatch(/Granny|Doctor|4711/);
  });
  it('the dialog shows the link length and no note about local files, even at a file:// address (opening from disk is not supported)', async () => {
    const a = fresh({ url: 'file:///home/me/index.html' }); await makeLink(a); expect(a.dlgText()).toMatch(/\d+ characters\./); expect(a.dlgText()).not.toMatch(/local file|only works on this computer/);
  });
  it('very long links (over 8,000 characters) come with a warning', async () => {
    const a = openApp(); const noise = () => Array.from({ length: 5000 }, () => String.fromCharCode(33 + Math.floor(Math.random() * 90))).join('');
    setData(a, blank({ events: Array.from({ length: 20 }, (_, i) => ev1({ id: 'e' + i, desc: noise() })) })); await makeLink(a);
    expect(a.dlgText()).toContain('This link is very long');
  });
  it('opening a link asks for the password', async () => {
    const a = fresh(); const link = await makeLink(a); const b = openApp({ url: link }); await b.sleep(10); expect(b.dlgTitle()).toBe('Password needed'); expect(b.q('#xDlg input').type).toBe('password');
  });
  it('a wrong password shows a message and lets you try again', async () => {
    const a = fresh(); const b = openApp({ url: await makeLink(a) }); await b.sleep(10); b.q('#xDlg input').value = PASSWORD + 'x'; b.click('Open');
    await waitFor(() => /Wrong password/.test(b.dlgText())); expect(b.dlgOpen()).toBe(true); expect(b.ev('state.S.events.length')).toBe(0);
  });
  it('the right password opens the shared workspace directly for a first-time visitor (nothing saved yet)', async () => {
    const a = fresh(); const b = openApp({ url: await makeLink(a) }); await b.sleep(10); b.q('#xDlg input').value = PASSWORD; b.click('Open');
    await waitFor(() => b.toast() === 'Shared schedule loaded'); expect(b.ev('state.S.events[0].title')).toBe('Doctor visit'); expect(b.ev('state.WS.length')).toBe(1); expect(b.ev('cw().name')).toBe('Granny care');
  });
  it('a visitor who already has data gets the import dialog instead, so nothing is overwritten silently', async () => {
    const a = fresh(); const link = await makeLink(a); const b = openApp({ url: link, storage: { [WS_KEY]: JSON.stringify({ version: 1, current: 'w', workspaces: [{ id: 'w', name: 'Mine', ...blank() }] }) } });
    await b.sleep(10); b.q('#xDlg input').value = PASSWORD; b.click('Open'); await waitFor(() => b.dlgTitle() === 'Import'); expect(b.ev('cw().name')).toBe('Mine');
  });
  it('after the password has been entered the data is gone from the address bar', async () => {
    const a = fresh(); const b = openApp({ url: await makeLink(a) }); await b.sleep(10); b.q('#xDlg input').value = PASSWORD; b.click('Open'); await waitFor(() => b.toast() === 'Shared schedule loaded'); expect(b.w.location.hash).toBe('');
  });
  it('cancelling the password dialog also removes the data from the address bar and loads nothing', async () => {
    const a = fresh(); const b = openApp({ url: await makeLink(a) }); await b.sleep(10); b.click('Cancel'); expect(b.w.location.hash).toBe(''); expect(b.ev('state.S.events.length')).toBe(0);
  });
  it.each([['#data=e1.@@@@'], ['#data=plain-old-link'], ['#data=e0.AAAA'], ['#data=ex.AAAA']])('a damaged or unknown link %s is refused with a message and cleaned from the address', async hash => {
    const b = openApp({ url: 'https://app.test/' + hash }); await b.sleep(10); expect(b.toast()).toBe('The shared link is invalid or damaged.'); expect(b.w.location.hash).toBe(''); expect(b.dlgOpen()).toBe(false);
  });
  it.each([['#data=e1.'], ['#data=e1.AQ'], ['#data=e1.AQAJJ8AAAAAAAAAAAAAAAAAAAAAAAAAA']])('a link with an empty or truncated payload %s is refused at once, without asking for a password', async hash => {
    const b = openApp({ url: 'https://app.test/' + hash }); await b.sleep(10); expect(b.toast()).toBe('The shared link is invalid or damaged.'); expect(b.dlgOpen()).toBe(false); expect(b.w.location.hash).toBe('');
  });
  it('a link that decompresses past 2 MB (a decompression bomb) says it is too big, not that it is invalid', async () => {
    const a = openApp(); const blob = await a.ev(`(async()=>{const z=await deflate(new Uint8Array(3e6));const i=new Uint8Array(1+z.length);i[0]=1;i.set(z,1);return b64u(await encryptBytes(i,${JSON.stringify(PASSWORD)}))})()`);
    const b = openApp({ url: 'https://app.test/#data=e1.' + blob }); await b.sleep(10); b.q('#xDlg input').value = PASSWORD; b.click('Open');
    await waitFor(() => /too many items/.test(b.dlgText())); expect(b.dlgText()).not.toMatch(/not a valid/); expect(b.ev('state.S.events.length')).toBe(0);
  });
  it('a damaged encrypted link asks for the password but then says the data was altered', async () => {
    const a = fresh(); const data = dataOf(await makeLink(a)); const broken = data.slice(0, -6) + (data.at(-6) === 'A' ? 'B' : 'A') + data.slice(-5);
    const b = openApp({ url: 'https://app.test/#data=e1.' + broken }); await b.sleep(10); b.q('#xDlg input').value = PASSWORD; b.click('Open'); await waitFor(() => /altered/.test(b.dlgText()));
  });
  it('a link opened in a browser without Web Crypto says that encryption is not available and to use https', async () => {
    const b = openApp({ url: 'https://app.test/#data=e1.AAAA', crypto: false }); await b.sleep(10); expect(b.toast()).toBe('Encryption is not available here. Use a modern browser, and open the app over https.');
  });
  it('a link pasted into an already running page (hash change) is handled too', async () => {
    const a = fresh(); const link = await makeLink(a); const b = openApp(); b.w.location.hash = '#data=e1.' + dataOf(link); await waitFor(() => b.dlgTitle() === 'Password needed');
  });
  it('a link with too many items is refused after decryption with the size message', async () => {
    const a = openApp(); const huge = JSON.stringify(workspace({ events: Array.from({ length: 5001 }, (_, i) => ev1({ id: 'e' + i })) }));
    const blob = await a.ev(`seal(JSON.parse(${JSON.stringify(huge)}),${JSON.stringify(PASSWORD)}).then(b=>b64u(b))`);
    const b = openApp({ url: 'https://app.test/#data=e1.' + blob }); await b.sleep(10); b.q('#xDlg input').value = PASSWORD; b.click('Open'); await waitFor(() => /too many items/.test(b.toast()));
  });
});

describe('R-SHARE-10 A kiosk address (#data=e1.<blob>&pw=<password>) opens without asking, replaces its own workspace and saves it to browser memory', () => {
  const kiosk = (link, pw = PASSWORD, extra = '') => 'https://app.test/#data=e1.' + dataOf(link) + '&pw=' + encodeURIComponent(pw) + extra;
  const stored = b => JSON.parse(b.storage()[WS_KEY] || 'null');
  const mine = (id, extra = {}) => ({ [WS_KEY]: JSON.stringify({ version: FMT, current: id, workspaces: [{ id, name: 'Old copy', ...blank({ events: [ev1({ id: 'old', title: 'Old event' })] }), ...extra }] }) });
  it('a first-time visitor gets the workspace at once, with no password dialog, and it is saved to browser memory', async () => {
    const a = fresh(); const b = openApp({ url: kiosk(await makeLink(a)) });
    await waitFor(() => b.toast() === 'Saved to browser memory'); expect(b.dlgOpen()).toBe(false);
    expect(b.ev('state.S.events[0].title')).toBe('Doctor visit'); expect(b.ev('cw().name')).toBe('Granny care');
    expect(stored(b).workspaces[0].events[0].title).toBe('Doctor visit');
  });
  it('the workspace with the same id is replaced silently, takes the new name, and stays undoable', async () => {
    const a = fresh(); const id = a.ev('cw().id'); const b = openApp({ url: kiosk(await makeLink(a)), storage: mine(id) });
    await waitFor(() => b.toast() === 'Saved to browser memory'); expect(b.dlgOpen()).toBe(false);
    expect(b.ev('state.WS.length')).toBe(1); expect(b.ev('cw().id')).toBe(id); expect(b.ev('cw().name')).toBe('Granny care');
    expect(b.ev('state.S.events.map(e=>e.title).join()')).toBe('Doctor visit'); expect(stored(b).workspaces[0].events[0].title).toBe('Doctor visit');
    b.ev('undo()'); expect(b.ev('state.S.events[0].title')).toBe('Old event');
  });
  it('R-DATA-13 an older file still replaces the workspace without asking, and its times are noted', async () => {
    const a = fresh(); a.ev("state.S.changed='2026-12-01T10:00:00.000Z'"); const id = a.ev('cw().id'); const b = openApp({ url: kiosk(await makeLink(a)), storage: mine(id, { changed: '2027-01-01T10:00:00.000Z' }) });
    await waitFor(() => b.toast() === 'Saved to browser memory'); expect(b.dlgOpen()).toBe(false); expect(b.ev('state.S.changed')).toBe('2026-12-01T10:00:00.000Z');
    expect(b.ev('state.prefs.savedAt[state.curId]')).toMatchObject({ base: '2026-12-01T10:00:00.000Z', file: expect.stringMatching(/Z$/), mem: expect.stringMatching(/Z$/) });
  });
  it('a workspace with the same id that is not the current one is replaced and switched to', async () => {
    const a = fresh(); const id = a.ev('cw().id');
    const st = { version: FMT, current: 'other', workspaces: [{ id: 'other', name: 'Other', ...blank() }, { id, name: 'Old copy', ...blank() }] };
    const b = openApp({ url: kiosk(await makeLink(a)), storage: { [WS_KEY]: JSON.stringify(st) } });
    await waitFor(() => b.toast() === 'Saved to browser memory'); expect(b.ev('state.curId')).toBe(id); expect(b.ev('state.S.events[0].title')).toBe('Doctor visit'); expect(b.ev('state.WS.length')).toBe(2);
  });
  it('unsaved changes in that workspace are never overwritten: the usual import dialog opens instead', async () => {
    const a = fresh(); const id = a.ev('cw().id'); const link = await makeLink(a); const b = openApp({ storage: mine(id) });
    b.ev('state.S.desc="edited here"'); b.w.location.hash = kiosk(link).split('#')[1];
    await waitFor(() => b.dlgTitle() === 'Import'); expect(b.ev('state.S.events[0].title')).toBe('Old event');
  });
  it('a browser with other saved workspaces (no matching id) gets the import dialog, not a silent change', async () => {
    const a = fresh(); const b = openApp({ url: kiosk(await makeLink(a)), storage: mine('someone-else') });
    await waitFor(() => b.dlgTitle() === 'Import'); expect(b.ev('cw().name')).toBe('Old copy');
  });
  it('a wrong password shows the kiosk message, opens no dialog, keeps what is shown and cleans the address', async () => {
    const a = fresh(); const id = a.ev('cw().id'); const b = openApp({ url: kiosk(await makeLink(a), PASSWORD + 'x'), storage: mine(id) });
    await waitFor(() => /kiosk’s password does not open/.test(b.toast())); expect(b.dlgOpen()).toBe(false);
    expect(b.ev('state.S.events[0].title')).toBe('Old event'); expect(b.w.location.hash).toBe(''); expect(stored(b).workspaces[0].events[0].title).toBe('Old event');
  });
  it('the data and the password are removed from the address bar once it is open', async () => {
    const a = fresh(); const b = openApp({ url: kiosk(await makeLink(a)) }); await waitFor(() => b.toast() === 'Saved to browser memory'); expect(b.w.location.hash).toBe(''); expect(b.w.location.href).not.toMatch(/pw=/);
  });
  it('a password with spaces, & and % works when it is URI-encoded in the address', async () => {
    const pw = 'kitchen wall & 100% sure, ok'; const a = fresh(); const b = openApp({ url: kiosk(await makeLink(a, { pw }), pw) });
    await waitFor(() => b.toast() === 'Saved to browser memory'); expect(b.ev('state.S.events[0].title')).toBe('Doctor visit');
  });
  it('&layout=phone switches this browser to the phone view (as Settings → Layout → Phone), and &layout=desk to the computer layout', async () => {
    const a = fresh(); const link = await makeLink(a);
    const b = openApp({ url: kiosk(link, PASSWORD, '&layout=phone') }); await waitFor(() => b.toast() === 'Saved to browser memory');
    expect(b.ev('state.prefs.layout')).toBe('phone'); expect(b.ev('document.documentElement.classList.contains("phv")')).toBe(true);
    const c = openApp({ url: kiosk(link, PASSWORD, '&layout=desk'), phone: true }); await waitFor(() => c.toast() === 'Saved to browser memory');
    expect(c.ev('state.prefs.layout')).toBe('desk'); expect(c.ev('document.documentElement.classList.contains("phv")')).toBe(false);
  });
  it('an unknown layout value is ignored and the layout stays Automatic', async () => {
    const a = fresh(); const b = openApp({ url: kiosk(await makeLink(a), PASSWORD, '&layout=tv') }); await waitFor(() => b.toast() === 'Saved to browser memory'); expect(b.ev('state.prefs.layout')).toBe(undefined);
  });
  it('a link without &pw still asks for the password (only the kiosk address skips it)', async () => {
    const a = fresh(); const b = openApp({ url: 'https://app.test/#data=e1.' + dataOf(await makeLink(a)) + '&layout=phone' }); await b.sleep(10); expect(b.dlgTitle()).toBe('Password needed');
  });
  it('the Share dialog never offers an address with the password in it', async () => {
    const a = fresh(); const link = await makeLink(a); expect(link).not.toMatch(/[&?]pw=/); expect(a.dlgText()).not.toMatch(/pw=/);
  });
});

describe('R-SHARE-06 Encrypted JSON files', () => {
  it('the file is named weekly-schedules-<date>-encrypted.json', async () => {
    const a = fresh(); await makeFile(a); expect(a.w.__download).toMatch(/^weekly-schedules-\d{4}-\d{2}-\d{2}-encrypted\.json$/);
  });
  it('the file is a small container with format, version and the encrypted data', async () => {
    const a = fresh(); const f = JSON.parse(await makeFile(a)); expect(Object.keys(f).sort()).toEqual(['data', 'format', 'version']); expect(f).toMatchObject({ format: 'weekly-schedules-encrypted', version: 1 });
  });
  it('a toast confirms the save', async () => {
    const a = fresh(); await makeFile(a); expect(a.toast()).toBe('Saved to JSON file');
  });
  it('contains only the current workspace, and never asks which workspaces to save', async () => {
    const a = fresh(); a.ev('addWorkspace()'); a.ev('switchWs(state.WS[0].id)'); a.toolbar('save').click(); a.click('JSON file'); await a.sleep(10); expect(a.dlgTitle()).toBe('Save JSON file');
    setPw(a, PASSWORD); a.click('Save file'); await waitFor(() => a.w.__file); const w = await decrypt(a, JSON.parse(a.w.__file).data); expect(w.name).toBe('Granny care'); expect(w.events).toHaveLength(1);
  });
  it('opening it asks for the password, then offers the import choices', async () => {
    const a = fresh(); const text = await makeFile(a); const b = openApp({ promptAnswer: 'x', storage: { [WS_KEY]: JSON.stringify({ version: 1, current: 'w', workspaces: [{ id: 'w', name: 'Mine', ...blank() }] }) } });
    b.d.getElementById('file').onchange({ target: { files: [{ name: 'f.json', text: async () => text }], value: '' } }); await waitFor(() => b.dlgTitle() === 'Password needed');
    b.q('#xDlg input').value = PASSWORD; b.click('Open'); await waitFor(() => b.dlgTitle() === 'Import'); expect(b.dlgText()).toContain('Granny care');
  });
  it('the password is asked again after a mistake and the file stays unopened until it is right', async () => {
    const a = fresh(); const text = await makeFile(a); const b = openApp();
    b.d.getElementById('file').onchange({ target: { files: [{ name: 'f.json', text: async () => text }], value: '' } }); await waitFor(() => b.dlgTitle() === 'Password needed');
    b.q('#xDlg input').value = 'wrong'; b.click('Open'); await waitFor(() => /Wrong password/.test(b.dlgText())); expect(b.ev('state.S.events.length')).toBe(0);
  });
  it.each([[''], ['AQ']])('an encrypted file whose data is empty or truncated (%j) is refused at once as not valid, without asking for a password', async data => {
    const b = openApp(); b.d.getElementById('file').onchange({ target: { files: [{ name: 'f.json', text: async () => JSON.stringify({ format: 'weekly-schedules-encrypted', version: 1, data }) }], value: '' } });
    await waitFor(() => b.log.alerts.length); expect(b.log.alerts[0]).toContain('not a valid schedule save file'); expect(b.dlgOpen()).toBe(false);
  });
  it('plain JSON files from earlier versions can still be opened (only creating them is gone)', async () => {
    const b = openApp(); b.d.getElementById('file').onchange({ target: { files: [{ name: 'old.json', text: async () => JSON.stringify(workspace()) }], value: '' } }); await b.sleep(30); expect(b.dlgTitle()).toBe('Import'); expect(b.dlgText()).toContain('Test workspace');
  });
  it('an encrypted file whose layout byte is damaged (0) is refused at once, without asking for a password', async () => {
    const a = fresh(); const f = JSON.parse(await makeFile(a)); const bytes = Buffer.from(f.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64'); bytes[0] = 0;
    f.data = bytes.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const b = openApp(); b.d.getElementById('file').onchange({ target: { files: [{ name: 'f.json', text: async () => JSON.stringify(f) }], value: '' } });
    await waitFor(() => b.log.alerts.length); expect(b.log.alerts[0]).toContain('not a valid schedule save file'); expect(b.dlgOpen()).toBe(false);
  });
  it('an encrypted file opened without Web Crypto explains why it cannot be read', async () => {
    const a = fresh(); const text = await makeFile(a); const b = openApp({ crypto: false });
    b.d.getElementById('file').onchange({ target: { files: [{ name: 'f.json', text: async () => text }], value: '' } }); await b.sleep(30); expect(b.log.alerts[0]).toContain('Encryption is not available here');
  });
});

describe('R-SHARE-07 Unencrypted JSON files, only when chosen, with a clear warning', () => {
  const choosePlain = async a => { await protectDialog(a, 'file'); a.qa('#xDlg .encsel button').find(b => b.textContent === 'Unencrypted').click(); };
  async function makePlain(a, { anon = false } = {}) { await choosePlain(a); if (anon) tick(a); a.click('Save file'); await waitFor(() => a.w.__file); return a.w.__file; }
  it('choosing "Unencrypted" hides the password and shows a warning about who can read the file', async () => {
    const a = fresh(); await choosePlain(a);
    expect(a.q('#xDlg input.pwf').closest('[hidden]')).not.toBeNull(); const w = a.q('#xDlg .plainwarn');
    expect(w.hidden).toBe(false); expect(w.textContent).toMatch(/Anyone who gets this file can read everything/); expect(w.textContent).toMatch(/vulnerable/); expect(w.textContent).toContain('Leave out personal details');
  });
  it('switching back to "Encrypted" brings the password field back and hides the warning', async () => {
    const a = fresh(); await choosePlain(a); a.qa('#xDlg .encsel button')[0].click();
    expect(a.q('#xDlg input.pwf').closest('[hidden]')).toBeNull(); expect(a.q('#xDlg .plainwarn').hidden).toBe(true);
  });
  it('the unencrypted file is readable JSON with everything in it, named weekly-schedules-<date>.json, and needs no password', async () => {
    const a = fresh(); await choosePlain(a); setPw(a, ''); a.click('Save file'); await waitFor(() => a.w.__file);
    const w = JSON.parse(a.w.__file); expect(a.w.__download).toMatch(/^weekly-schedules-\d{4}-\d{2}-\d{2}\.json$/);
    expect(w).toMatchObject({ version: FMT, name: 'Granny care' }); expect(w.people[0].name).toBe('Granny Rose'); expect(w.events[0].desc).toBe('door code 4711');
  });
  it('an unencrypted file counts as a backup of the workspace (it is no longer marked as unsaved)', async () => {
    const a = fresh(); expect(a.ev('isDirty()')).toBe(true); await makePlain(a); expect(a.ev('isDirty()')).toBe(false);
  });
  it('"Leave out personal details" also works for unencrypted files, and such a copy is not a backup', async () => {
    const a = fresh(); const w = JSON.parse(await makePlain(a, { anon: true }));
    expect(w.people[0].name).toBe('Person 1'); expect(JSON.stringify(w)).not.toMatch(/Rose|4711/); expect(a.ev('isDirty()')).toBe(true);
  });
  it('an unencrypted file opens without a password, through the usual import dialog', async () => {
    const a = fresh(); const text = await makePlain(a); const b = openApp();
    b.d.getElementById('file').onchange({ target: { files: [{ name: 'f.json', text: async () => text }], value: '' } }); await waitFor(() => b.dlgTitle() === 'Import');
    expect(b.dlgText()).toContain('Granny care');
  });
  it('the choice of "Unencrypted" is never remembered: the next file dialog starts on "Encrypted" again', async () => {
    const a = fresh(); await makePlain(a); a.w.__file = undefined; await protectDialog(a, 'file');
    expect(a.q('#xDlg .encsel button.on').textContent).toBe('Encrypted (recommended)');
  });
});

describe('R-SHARE-08 A file or link can hold only part of a workspace: chosen schedules and rhythms, and only some people\'s activities', () => {
  const fam = () => { const a = openApp(); setData(a, blank({
    people: [person({ id: 'K', name: 'Kid' }), person({ id: 'M', name: 'Mum', color: '#00a000' }), person({ id: 'X', name: 'Nobody uses me', color: '#0000a0' })],
    types: [{ id: 'ts', name: 'School', color: '#3b6df0', icon: 'work' }, { id: 'tw', name: 'Job', color: '#e5484d', icon: 'work' }],
    schedules: [sched({ id: 'h', name: 'Home' }), sched({ id: 'w', name: 'Work', color: '#e5484d' })],
    events: [ev1({ id: 'sc', title: 'School run', type: 'ts', schedules: ['h'], slots: [{ day: 0, start: 480, end: 510, person: 'M' }, { day: 1, start: 480, end: 510, person: 'M', inv: ['K'] }] }),
      ev1({ id: 'jb', title: 'Office', type: 'tw', schedules: ['w'], slots: [{ day: 0, start: 540, end: 1020, person: 'M' }] }),
      ev1({ id: 'bt', title: 'Both', schedules: ['h', 'w'], involved: ['K'], slots: [{ day: 2, start: 600, end: 660, person: 'M' }] })],
    rhythms: [{ id: 'r1', name: 'School days', visible: true }, { id: 'r2', name: 'Holidays', visible: false }],
    phases: [{ id: 'p1', title: 'Lunch', desc: '', color: '#2fa66a', rhythms: ['r1'], slots: [{ day: 0, start: 720, end: 780 }] }, { id: 'p2', title: 'Late', desc: '', color: '#2fa66a', rhythms: ['r2'], slots: [{ day: 0, start: 600, end: 660 }] }] }));
    a.ev('cw().name="Family"'); return a; };
  const choose = a => a.qa('#xDlg .partsel button')[1].click();
  const box = (a, group, name) => a.qa('#xDlg .partg').find(g => g.querySelector('.partgh').textContent.startsWith(group)).querySelectorAll('label').values().find(l => l.textContent.trim() === name).querySelector('input');
  const untick = (a, group, name, v = false) => { const i = box(a, group, name); i.checked = v; i.dispatchEvent(new a.w.Event('change')); };
  const plainFile = async a => { a.qa('#xDlg .encsel button')[1].click(); a.click('Save file'); await waitFor(() => a.w.__file); return JSON.parse(a.w.__file); };
  it('the dialog asks what to include, Everything by default; Choose… lists the schedules, the rhythms and the people', async () => {
    const a = fam(); await protectDialog(a, 'file'); expect(a.q('#xDlg .parth').textContent).toBe('What to include');
    expect(a.qa('#xDlg .partsel button').map(b => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([['Everything', 'true'], ['Choose…', 'false']]); expect(a.q('#xDlg .partl').hidden).toBe(true);
    choose(a); expect(a.qa('#xDlg .partgh').map(h => h.textContent.trim())).toEqual(['Schedules', 'Rhythms', 'Only the activities of ⓘ']);
    expect(a.q('#xDlg .partsum').textContent).toContain('3 of 3 events, 2 of 2 phases');
  });
  it('unticked schedules and rhythms stay out, with their events and phases; an event in two schedules keeps the ticked one', async () => {
    const a = fam(); await protectDialog(a, 'file'); choose(a); untick(a, 'Schedules', 'Work'); untick(a, 'Rhythms', 'Holidays');
    expect(a.q('#xDlg .partsum').textContent).toContain('2 of 3 events, 1 of 2 phases'); const f = await plainFile(a);
    expect(f.schedules.map(s => s.name)).toEqual(['Home']); expect(f.events.map(e => [e.title, e.schedules])).toEqual([['School run', ['h']], ['Both', ['h']]]);
    expect(f.rhythms.map(r => r.name)).toEqual(['School days']); expect(f.phases.map(p => p.title)).toEqual(['Lunch']);
  });
  it('only the activities of the people ticked: the times they perform or are involved in', async () => {
    const a = fam(); await protectDialog(a, 'file'); choose(a); untick(a, 'Only the activities of', 'Kid', true); const f = await plainFile(a);
    expect(f.events.map(e => [e.title, e.slots.map(s => s.day)])).toEqual([['School run', [1]], ['Both', [2]]]);
  });
  it('only the people and activity types still used travel; the file gets a new id and keeps the name', async () => {
    const a = fam(); await protectDialog(a, 'file'); choose(a); untick(a, 'Schedules', 'Work'); const f = await plainFile(a);
    expect(f.people.map(q => q.name)).toEqual(['Kid', 'Mum']); expect(f.types.map(t => t.name)).toEqual(['School']); expect(f.name).toBe('Family'); expect(f.id).not.toBe(a.ev('cw().id'));
  });
  it('a partial copy is not a backup: the workspace stays unsaved to file; Everything still is one', async () => {
    const a = fam(); a.ev('cw().lf=null'); await protectDialog(a, 'file'); choose(a); untick(a, 'Schedules', 'Work'); await plainFile(a); expect(a.ev('cw().lf')).toBeNull();
    a.w.__file = undefined; await protectDialog(a, 'file'); await plainFile(a); expect(a.ev('cw().lf===keyOf(state.S)')).toBe(true);
  });
  it('it combines with Leave out personal details, and works for links too', async () => {
    const a = fam(); await protectDialog(a, 'link'); setPw(a, PASSWORD); tick(a); choose(a); untick(a, 'Schedules', 'Work'); a.click('Create link');
    const link = (await waitFor(() => a.q('#xDlg textarea'))).value; const f = await decrypt(a, dataOf(link));
    expect(f.people.map(q => q.name)).toEqual(['Person 1', 'Person 2']); expect(f.schedules.map(s => s.name)).toEqual(['Home']);
  });
  it('nothing left to share is refused with a message', async () => {
    const a = fam(); await protectDialog(a, 'file'); choose(a); untick(a, 'Schedules', 'Home'); untick(a, 'Schedules', 'Work'); untick(a, 'Rhythms', 'School days'); untick(a, 'Rhythms', 'Holidays');
    a.qa('#xDlg .encsel button')[1].click(); a.click('Save file'); expect(a.q('#xDlg .partsum').textContent).toContain('Nothing to share'); expect(a.w.__file).toBeUndefined();
  });
  it('the What to include choice is translated into Spanish', async () => {
    const a = openApp({ languages: ['es'] }); setData(a, rich()); a.toolbar('save').click(); a.click('Archivo JSON'); await a.sleep(10);
    expect(a.qa('#xDlg .partsel button').map(b => b.textContent)).toEqual(['Todo', 'Elegir…']);
  });
});

describe('R-SHARE-06 Downloaded files are named after today\'s local date, not the UTC date', () => {
  // UTC+14: at 09:00 on 23 October local time it is still 22 October in UTC
  const atKiritimati = fn => async () => { const tz = process.env.TZ; process.env.TZ = 'Pacific/Kiritimati'; try { await fn(); } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; } };
  const early = () => { const a = openApp({ now: [2026, 9, 23, 9, 0] }); setData(a, rich()); return a; };
  it('the unencrypted JSON file, the calendar file and the statistics CSV all carry the local date', atKiritimati(async () => {
    const a = early(); expect(a.ev('new Date().toISOString().slice(0,10)')).toBe('2026-10-22');
    a.ev('saveFile(null,false,null)'); await a.sleep(10); expect(a.w.__download).toBe('weekly-schedules-2026-10-23.json');
    a.ev('saveIcs("x")'); expect(a.w.__download).toBe('weekly-schedules-2026-10-23.ics');
    a.ev('openStats()'); a.click('Download CSV'); expect(a.w.__download).toBe('weekly-schedules-stats-2026-10-23.csv');
  }));
});

describe('R-SHARE-11 The browser\'s password manager keeps the password of a workspace (the app never does)', () => {
  const credStub = a => { const stored = []; a.w.PasswordCredential = class { constructor(o) { Object.assign(this, o); } };
    Object.defineProperty(a.w.navigator, 'credentials', { configurable: true, value: { store: c => { stored.push({ id: c.id, password: c.password, name: c.name }); return Promise.resolve(); } } }); return stored; };
  it('the password is in a form with a hidden username field holding the workspace\'s name, as password managers expect', async () => {
    const a = fresh(); await protectDialog(a, 'file'); const pw = a.q('#xDlg input.pwf'), form = pw.closest('form'); expect(form).not.toBeNull();
    const un = form.querySelector('input[autocomplete=username]'); expect(un.value).toBe('Granny care'); expect(un.hidden).toBe(true); expect(un.tabIndex).toBe(-1);
    expect(pw.getAttribute('autocomplete')).toBe('current-password'); expect(pw.type).toBe('password');
  });
  it('submitting the form (Enter in the field) never reloads the page or leaves the dialog', async () => {
    const a = fresh(); await protectDialog(a, 'link'); const form = a.q('#xDlg input.pwf').closest('form');
    const e = new a.w.Event('submit', { cancelable: true }); form.dispatchEvent(e); expect(e.defaultPrevented).toBe(true); expect(a.dlgOpen()).toBe(true);
  });
  it('the field\'s tooltip explains one password per workspace, kept by the password manager under the workspace\'s name', async () => {
    const a = fresh(); await protectDialog(a, 'file'); const tip = a.q('#xDlg form .tip'); expect(tip.title).toMatch(/one password per workspace/); expect(tip.title).toMatch(/workspace's name/); expect(tip.title).toMatch(/never keeps the password/); expect(tip.__t).toBe(tip.title);
  });
  it('in Chrome (PasswordCredential) saving a file offers the password to the manager under the workspace\'s name', async () => {
    const a = fresh(); const stored = credStub(a); await makeFile(a); expect(stored).toEqual([{ id: 'Granny care', password: PASSWORD, name: 'Granny care' }]);
  });
  it('in Chrome creating a link offers its password too, and the link still opens with it', async () => {
    const a = fresh(); const stored = credStub(a); const link = await makeLink(a); expect(stored).toEqual([{ id: 'Granny care', password: PASSWORD, name: 'Granny care' }]); expect(link).toContain('#data=e1.');
  });
  it('a refused password (too short) and an unencrypted file are never offered to the manager', async () => {
    const a = fresh(); const stored = credStub(a); await protectDialog(a, 'link'); setPw(a, 'short'); a.click('Create link'); expect(stored).toEqual([]);
    a.click('Cancel'); await protectDialog(a, 'file'); a.qa('#xDlg .encsel button').find(b => b.textContent === 'Unencrypted').click(); a.click('Save file'); await waitFor(() => a.w.__file); expect(stored).toEqual([]);
  });
  it('a manager that fails or refuses does not stop the file from being saved', async () => {
    const a = fresh(); credStub(a); a.w.navigator.credentials.store = () => Promise.reject(new Error('no')); const text = await makeFile(a); expect(JSON.parse(text).format).toBe('weekly-schedules-encrypted');
  });
  it('without PasswordCredential the form is submitted (and the submission cancelled), which other managers notice', async () => {
    const a = fresh(); await protectDialog(a, 'file'); const form = a.q('#xDlg input.pwf').closest('form'); let seen = 0; form.addEventListener('submit', () => { seen++; });
    setPw(a, PASSWORD); a.click('Save file'); await waitFor(() => a.w.__file); expect(seen).toBe(1);
  });
  it('the app keeps the password nowhere: not in browser memory, settings or the workspace', async () => {
    const a = fresh(); credStub(a); a.toolbar('save').click(); a.click('Browser memory'); await makeLink(a); await makeFile(a);
    expect(Object.values(a.storage()).join('\n')).not.toContain(PASSWORD); expect(a.ev('JSON.stringify(state)')).not.toContain(PASSWORD);
  });
  it('the dialog that opens a file or link lets the password manager fill in the password', async () => {
    const a = fresh(); const b = openApp({ url: await makeLink(a) }); await b.sleep(10); expect(b.q('#xDlg input[type=password]').getAttribute('autocomplete')).toBe('current-password');
  });
  it('the Spanish tooltip and hint say the same', async () => {
    const a = fresh({ languages: ['es-ES'] }); a.toolbar('save').click(); a.click('Archivo JSON'); await a.sleep(10);
    expect(a.q('#xDlg form .tip').title).toMatch(/una contraseña por espacio/); a.click('Guardar archivo'); expect(a.q('#xDlg .err').textContent).toMatch(/Sugerir una/);
    expect(a.qa('#xDlg .row button').map(b => b.textContent)).toEqual(['Sugerir una']);
  });
});
