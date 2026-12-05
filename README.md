# WardrobeOS 👔✨
**An AI-powered digital wardrobe and usage tracker that helps you wear what you own, track real garment value, and declutter with confidence.**

Built for the **JustBuildLah with Gemini 4** Hackathon (Prompt Builders Track) at Google Singapore.

> *"Ever stared at a packed closet feeling like you have nothing to wear—only to realize half your clothes haven’t been touched in months?"*

---

### 🎯 Main Objective
The core goal of **WardrobeOS** is to help everyday people regain full visibility over their closet—without tedious manual tracking—so they can make better use of the clothes they already own, avoid buying duplicates, and easily sort out **rarely or barely worn items** to **donate, resell, or recycle** during a closet cleanup.

---

### 💡 The Problem
Over time, it is easy to buy so many clothes that you lose track of what you actually own—and worse, have no clear idea which pieces you genuinely wear versus which ones sit untouched at the back of your closet.

When it is finally time to do a **closet cleanup**, deciding what to keep, resell, donate, or recycle becomes pure guesswork because you have no record of real usage. Traditional wardrobe apps fail to solve this because users abandon them within a week due to two huge friction points:
1. **Tedious Setup:** Manually photographing and typing details for dozens of garments takes hours.
2. **Manual Daily Logging:** Nobody remembers to open an app every morning just to tap what they wore.

**WardrobeOS removes both barriers:** Using Gemini AI, it builds a complete inventory and daily wear log automatically in the background—turning your closet into actionable data on what you love wearing versus what is ready to be recycled or rehomed.

---

## Core Features

1. **Snap & Auto-Catalog + Brand Size Registry**
   - Upload or photograph a garment or store price tag (`POST /api/ai/catalog`).
   - Gemini Flash Vision (`gemini-3.5-flash-lite`) extracts Item Name, Category (`Headwear`, `Tops`, `Bottoms`, `Footwear`, `Accessories`), Brand, Primary Color, Estimated Fabric, Size, Price, and `needsStudioClean` into an editable **Quick Confirmation Card**.
   - **Size Registry** automatically aggregates your logged sizes by brand (e.g., Uniqlo, Nike, Zara, COS, Bellroy).

2. **AI Studio-Clean Flat-Lay Cleanup (Nano Banana 2.1)**
   - One-click **Studio Clean** (`POST /api/ai/studio-clean`) powered by `gemini-nano-banana-2.1` isolates the garment, removes hands, hangers, and room clutter, and renders a centered `#F4F4F2` studio flat-lay while preserving original logos, prints, stripes, and fabric texture.
   - Includes a **Before / After** toggle in both Intake and Catalog cards, preserving `originalImageUrl`.

3. **Interactive Carousel Outfit Studio & Hands-Free Voice Stylist**
   - 5-row vertical stack of horizontal swipe/arrow carousels (`Headwear`, `Tops`, `Bottoms`, `Footwear`, `Accessories`) with include/skip toggles, shuffle, wear logging, and saved lookbooks.
   - **Ask Stylist** (`POST /api/ai/stylist`) captures microphone audio with a live Web Audio level meter, transcribes your request, checks local weather via Google Search grounding, and composes an outfit strictly from your owned inventory.

4. **OOTD Mirror Selfie Review & Confirm + Cost-Per-Wear Analytics**
   - Upload a daily mirror selfie (`POST /api/ai/ootd/analyze`) to detect worn pieces (including layered inner tops) and review them inline with a searchable catalog picker before confirming (`POST /api/ootd/confirm`).
   - **CPW Ledger** (`Price ÷ Wears`) highlights **Best Value** and **Underused** pieces, plus an **OOTD Mirror Archive** with inline match and occasion editing (`PATCH /api/ootd/:id`).

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js 22, Express (`0.0.0.0:${PORT:-8080}`), JSON + local upload storage (`data/`)
- **AI**: Official Google GenAI SDK (`@google/genai`) — `gemini-3.5-flash-lite` (vision, audio, search grounding) & `gemini-nano-banana-2.1` (image cleanup)
- **Container / Hosting**: Multi-stage Docker image configured for Google Cloud Run (`PORT=8080`)

## Environment Variables

Copy `.env.example` to `.env` for local runs (never commit `.env`):

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1
PORT=8080
```

> `GEMINI_IMAGE_MODEL` defaults to `gemini-nano-banana-2.1` if omitted.

## Local Development

```bash
npm install
npm run build
npm start
```

Open [http://localhost:8080](http://localhost:8080). The app pre-seeds 6 starter wardrobe items and 1 starter outfit automatically on first boot.

For frontend HMR while running the API server separately:

```bash
# Terminal 1
npm run server
# Terminal 2
npm run dev
```

## Google Cloud Run Deployment

```bash
gcloud run deploy wardrobe-os \
  --source . \
  --port 8080 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_MODEL=gemini-3.5-flash-lite \
  --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest
```

## License

[MIT](LICENSE)
