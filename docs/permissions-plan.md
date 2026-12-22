# Plan: roles and per-person access

Date: 22/12/2026. This is a plan only. Nothing has been built.

## 1. What you want

- Every staff member keeps their **role**. A Sales person stays Sales.
- **Admin and Manager** can give one staff member **extra access** to a specific thing, without changing their role.
  Example: Priya Pithava stays Sales but can approve and revert policy forms.
- Extra access can be taken back at any time.
- Every change is **logged**: who gave what to whom, and when.

## 2. How it works today

- Only the **Super Admin** can give extra access, in **Users → Edit**.
- The edit box shows only one tick: **Can approve policies**.
- A **Manager cannot** give any access to anyone.
- The list has 169 permissions, but **108 do nothing**. Many rules go by role name, so no tick can change them.
- Some things are open to **every staff member**: Cheques, Credit, Loan inquiries and DL work. Editing and deleting RTO records is open to everyone too.

## 3. The new list of access rights

The 169 names become about 30 clear rights. **Every one of them will really work** on the website, the phone app and the server.

"Can give" says who may give the right to one person on top of their role.

| # | Access right | What it opens | Roles that have it | Can give |
|---|---|---|---|---|
| 1 | My customers | Own list, calls, follow-ups, quotations | Sales, Field, CRM, Manager, Admin | Admin, Manager |
| 2 | See all customers | All staff's customers and unallotted ones | Manager, Admin | Admin, Manager |
| 3 | Assign customers | Allot and move customers between staff | Manager, Admin | Admin, Manager |
| 4 | Import list | Import Excel and Google Sheets | Admin | Admin |
| 5 | Delete customers | Trash and restore | Manager, Admin | Admin |
| 6 | Fill policy forms | Policy To Be Done form and PDFs, own customers | Sales, Manager, Admin | Admin, Manager |
| 7 | **Approve policies** | Check, Approve and Revert other staff's forms | Manager, Admin | Admin, Manager |
| 8 | Issue policies | Policy number, issued PDF | Manager, Admin | Admin |
| 9 | Policies PDF | See the issued policy PDFs of all staff | Manager, Admin | Admin, Manager |
| 10 | Rate calculator | Calculate rates (all staff) | All | — |
| 11 | Rate settings | Companies, categories, Quotation Relationship | Admin | Admin |
| 12 | **See profit and margin** | Profit and margin % everywhere | Admin | Admin only |
| 13 | Quotation Guide edit | Edit the guide | Manager, Admin | Admin |
| 14 | CRM | CRM pipeline and visits | CRM, Field, Sales, Manager, Admin | Admin, Manager |
| 15 | CRM revenue | Revenue figures in CRM | CRM, Manager, Admin | Admin |
| 16 | Claims | Claims hub: see and work | Claims, Manager, Admin | Admin, Manager |
| 17 | RTO and Vahan | RTO work | RTO, Manager, Admin | Admin, Manager |
| 18 | Fitness | Fitness desk | Manager, Admin | Admin, Manager |
| 19 | Driving licence | DL work | RTO, Manager, Admin | Admin, Manager |
| 20 | Loans | Vehicle loans and loan inquiries | Loan, Manager, Admin | Admin, Manager |
| 21 | **Hisab: see** | Daily Hisab, summary and change log | Accountant, Manager, Admin | Admin |
| 22 | **Hisab: edit** | Add and change Hisab entries | Accountant, Manager, Admin | Admin |
| 23 | Cheques | Cheque clearing | Accountant, Manager, Admin | Admin |
| 24 | Credit | Credit books and collection tasks | Accountant, Manager, Admin | Admin |
| 25 | Finance and ledger | Finance, transactions, money due | Accountant, Manager, Admin | Admin |
| 26 | Reports | Reports page | Manager, Admin | Admin |
| 27 | Data approvals | Approve data corrections | Manager, Admin | Admin, Manager |
| 28 | Staff list | See and edit staff details | HR, Manager, Admin | Admin |
| 29 | Staff salaries | Salary setup and payroll | HR, Admin | Admin only |
| 30 | HR desk: manage | Leave, attendance, holidays, shifts approval | HR, Admin | Admin |
| 31 | Forms builder | Make forms and see responses | Manager, Admin | Admin |
| 32 | Give access | Give and take back these rights for staff | Manager (limited), Admin | Admin only |

Notes:
- **Admin only** rights (profit, salaries, giving access) can't be given by a Manager. This is so a Manager can't give themself or others more than they have.
- A Manager can only give rights that the **Manager also has**, and only from the "Admin, Manager" column.
- Nobody can give access to **themself**.
- HR will keep what it has today, unless you decide otherwise. You asked not to change HR now.

## 4. Screens

**Users → Edit → "Extra access" (website and phone)**
- A list of the rights above, each with a tick box and one line in plain words.
- Rights the person already has through their role show as ticked and greyed, with "from role".
- Rights the person can't be given by you show as locked.
- Saving shows: "Priya Pithava (Sales) can now: Approve policies."

**Users list:** a small badge "+2 access" next to anyone with extra rights. Tapping it shows what they are.

**Access log** (Admin): date (DD/MM/YYYY), who gave or took back, to whom, and which right.

**Roles & Permissions** (Admin): the same 32 rights per role instead of 169 names.

## 5. Order of work (each step on staging first, then you test, then live)

1. **Close the safety gaps.** Cheques, Credit, Loan inquiries, DL and RTO edit/delete get proper rights. No staff member loses anything they need for their job.
2. **New rights list.** Create the 32 rights. Give each role the rights that match what it can do **today**, so nobody notices a change. Priya Pithava keeps Approve policies.
3. **Make every screen and server action use these rights** instead of role names. This covers the website, phone app and server.
4. **Extra access screen** in Users for Admin and Manager, with the rules from section 3.
5. **Access log.**
6. **Test every role** (Admin, Manager, HR, Accountant, Sales, Claims, RTO, CRM, Field, Loan, Viewer). Also test one Sales person with extra rights and one without.
7. **Release to live** only when you say "push to production".

The old 169 names stay in the database until everything works, so nothing breaks while we change over.

## 6. Your decisions (22/12/2026)

1. **Admin and Manager** can give extra access to any staff member. A Manager can give only rights the Manager has. Admin-only rights (profit and margin, giving Admin rights) stay with Admin.
2. The **Manager sees all staff** and all their work, not only their own team.
3. **Salaries:** Admin, HR and Manager only. The Accountant no longer sees them.
4. **Approve policies** given to a staff member never covers their own forms.
5. Extra access lasts until it is taken back (no end date).
6. Everything is built and tested on **staging only**.

## 7. Questions (answered above)

1. Should the **Manager** be able to give extra access, or only Admin?
2. Should the Manager see **all staff's customers** (right 2)? Today the Manager sees only their own team's.
3. Should the **Accountant** see every staff member's **salary**? Today they can.
4. Should **Approve policies** given to a Sales person let them approve **their own** forms? Today it doesn't.
5. Can extra access have an **end date** (for example, only while someone is on leave), or is it always until taken back?
