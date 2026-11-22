# Password manager checklist (Chrome)

The automated tests (`tests/app/share.test.js`, `tests/e2e/share.spec.js`, R-SHARE-11) check the form, the attributes and that the
app hands the password to `navigator.credentials.store`; no test can drive Chrome's own password manager. This list is for
**Chrome on a computer**, signed in or not. Tick each step, or write what happened instead.

## Before you start
1. Open https://lvisintini.github.io/week-scheduler/ (GitHub Pages serves `main`, so push first to test the latest commits), or `npm run serve` and http://localhost:4173 (a separate site for the password manager).
2. Chrome → Settings → Passwords (Google Password Manager): *Offer to save passwords* is on, and this site is not under *Declined sites*.
3. Name the workspace *Test kitchen* (workspace menu → Rename) and add one event.

## Steps
| # | Do this | Expected | Result |
|---|---|---|---|
| 1 | **Save… → JSON file** | The password field is empty and masked; *Suggest one* beside it, *Show password* under it | |
| 2 | Tap **Save file** with the field empty | *Type a password, let your password manager fill it in, or use Suggest one.* The dialog stays open | |
| 3 | **Suggest one**, then **Save file** | The file downloads. Chrome asks to save the password, with *Test kitchen* as the username | |
| 4 | Accept. In Google Password Manager, open the site's entry | Username *Test kitchen*, the password that was suggested | |
| 5 | **Save… → JSON file** again | Chrome fills in the password (or offers it when you click the field) | |
| 6 | **Save file** | The file downloads; Chrome asks nothing (the password is already kept) | |
| 7 | **Save… → Shareable link**, let Chrome fill the password, **Create link** | The link dialog shows the same password; Chrome asks nothing | |
| 8 | **Save… → JSON file**, **Suggest one**, **Save file** | Chrome asks to **update** the password of *Test kitchen* | |
| 9 | Make a second workspace *Test office*, save a file with a suggested password | Chrome asks to save a second entry, *Test office*; in step 5's dialog of each workspace the right one is offered | |
| 10 | Open the file of step 3 (**Load… → JSON file**) | The password dialog lets Chrome fill in a saved password (click the field) | |
| 11 | In Firefox (optional): steps 1, 3 and 5 | Firefox may or may not offer to save (it watches forms); either way the file downloads and no error shows | |
| 12 | Throughout: DevTools console | No *Refused to…* messages and no errors | |

## Results
Not run yet.
