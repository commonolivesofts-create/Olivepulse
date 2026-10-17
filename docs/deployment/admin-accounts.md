# Admin accounts and two-step sign-in

## Have at least two Admin accounts in production

**Recommended: at least two people with an Admin account**, each with their own login (never a shared account).

Why: some things can only be done by an Admin, and an Admin cannot undo their own lock-out. With two Admins:

- if one Admin loses their phone **and** their recovery codes, the other removes their two-step sign-in (Employees → the person → Account → *Remove two-step sign-in*);
- if one Admin is away or leaves, the company is not stuck;
- role and permission changes always have someone who can check them.

The permission matrix already stops the last Admin from removing their own Admin rights (risk R-04). `npm run admin:create -- --force` creates a new Admin in an emergency.

## Two-step sign-in (5D-1)

Optional, for Admins: after the password, OlivePulse asks for a 6-digit code from an authenticator app (Microsoft Authenticator, Google Authenticator, …). Turn it on under **My account → Two-step sign-in**. During set-up you get **10 recovery codes**, shown once: each lets you sign in once without the phone. Keep them away from the phone (for example in a password manager).

### The key: `MFA_SECRET_KEY`

The authenticator secrets are stored encrypted with `MFA_SECRET_KEY` from `server/.env`. Generate it once, in a terminal inside `server/`:

```
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Copy the output (44 characters ending in `=`) into `server/.env`:

```
MFA_SECRET_KEY=paste-the-value-here
```

- Use a **different** value from `EMAIL_SECRET_KEY`.
- Keep it secret: not in Git, not in emails or chat.
- **Never change it** once people use two-step sign-in. With a different key their codes can no longer be checked and they cannot sign in until two-step sign-in is removed for them (below). Include `server/.env` in the server's backup.
- Restart the API after changing `server/.env`.

### Emergency: `npm run mfa:reset`

For the case where **nobody can remove it in the app** — for example the only Admin lost their phone and their recovery codes. Run it **on the server**, in `server/`:

```
npm run mfa:reset -- --email ada@example.com
```

It shows whose account it is, asks you to **type the email again** to confirm, then removes two-step sign-in from that one account. Their password does not change. It is recorded in the audit log ("Two-step sign-in removed on the server") and the person gets an email. There is no web page or API for this, so only someone who can log in to the server can use it.

After the reset, the person signs in with their password and should turn two-step sign-in on again straight away.
