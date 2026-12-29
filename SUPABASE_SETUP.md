# Free-Tier Cloud Database Setup (Supabase PostgreSQL)

Your app now supports **Supabase** (free-tier PostgreSQL) with **live real-time sync** between your **CX1000**, your **PC browser**, and **Vercel**.

When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are not set, the app keeps using local device storage automatically.

---

## Step 1: Create a free Supabase project
1. Go to https://supabase.com and sign in.
2. Click **New project**, pick a name (e.g. `rfid-stock-control`), choose the closest region (**Mumbai / `ap-south-1`** is great for India), set a strong database password, and click **Create new project**.
3. Wait ~1–2 minutes for the project to finish provisioning.

## Step 2: Create the database table
1. In the left sidebar of Supabase, open **SQL Editor → New query**.
2. Copy the entire contents of [supabase/schema.sql](supabase/schema.sql), paste it in, and click **Run**.
3. You should see `Success. No rows returned`.

## Step 3: Copy your Project URL & public Anon Key
1. Go to **Project Settings → API** (or **Data API** / **API Keys**).
2. Copy:
   - **Project URL** (looks like `https://xxxxxxxxxxxx.supabase.co`)
   - **Anon / Publishable key** (the *public* key — **never** use the `service_role` secret key!)

## Step 4: Add the keys to this project
1. Copy `.env.example` to `.env.local`:
   ```powershell
   Copy-Item .env.example .env.local
   ```
2. Edit `.env.local` with your values:
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
   ```
   *(Note: `.env.local` is in `.gitignore`, so it won't be committed to git.)*
3. Also add the same two variables in **Vercel → Project Settings → Environment Variables** if you deploy the web app there.

## Step 5: Rebuild & install on the CX1000
Because Vite bakes `VITE_*` variables into the bundle at build time, rebuild and reinstall once after creating `.env.local`:

```powershell
npm run cap:sync
```
Then build & install the APK (via Android Studio **Run ▶** or `gradlew.bat assembleDebug` + `adb install`).

The top banner on the CX1000 will change to:
> **`Hardware reader connected (865.700 - 868.100 MHz). Cloud DB synced (Supabase).`**

---

## Security reminder before live store use
The starter policy in `supabase/schema.sql` allows testing immediately without a login screen. Before putting sensitive live store data in production, enable **Supabase Auth** and restrict the RLS policy to signed-in staff accounts only.
