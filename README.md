# WardrobeOS 👔✨
**An AI-powered digital wardrobe, hands-free Voice Stylist, and Cost-Per-Wear (CPW) tracker that turns your closet into a daily utility.**

Built in one day for the **JustBuildLah with Gemini 4** Hackathon (Prompt Builders Track) at Google Singapore.

---

### 💡 The Problem
Most digital wardrobe apps are abandoned within a week because of two massive friction points:
1. **Manual Data Entry:** Photographing, cropping, and typing details for dozens of clothes takes hours.
2. **Manual Daily Logging:** Nobody remembers to open an app every morning to tap what they wore.

### 🚀 How WardrobeOS Works (End-to-End Daily Loop)
WardrobeOS replaces tedious manual logging with a fast, 3-step Gemini-powered workflow:

1. **5-Second Snap & Auto-Catalog (Intake + OCR)**
   - Upload a photo of any garment or retail price tag.
   - **Gemini Vision** extracts the item name, category (`Headwear`, `Tops`, `Bottoms`, `Footwear`, `Accessories`), brand, primary color, estimated fabric, size, and price.
   - Confirm in one tap to save the item and auto-update your **Cross-Brand Size Registry** (tracking your exact fit across brands like Uniqlo, Zara, and Nike).
2. **Interactive Carousel Studio & Hands-Free Voice Stylist**
   - Mix and match owned pieces across 5 stacked horizontal carousels to build and save outfits.
   - Tap **"Ask Stylist"** to speak naturally (e.g., *"What should I wear for a humid outdoor dinner in Singapore tonight?"*). Powered by **Gemini Audio + Google Search Grounding**, WardrobeOS checks live local weather and recommends an outfit **strictly from clothes you already own**.
3. **2-Second Mirror Selfie Auto-Log & Cost-Per-Wear (CPW) Analytics**
   - Snap a daily OOTD mirror selfie before heading out.
   - **Gemini Vision** matches the outfit in your selfie against your saved closet, automatically increments wear counts (`+1`), archives your OOTD, and recalculates real-time **Cost-Per-Wear (`Price ÷ Wears`)**—highlighting **Hero Pieces** (best value) vs. **Underused Items**.

---

### 🛠️ Built With (Google Stack)
- **Gemini Flash (Vision & Multimodal):** Garment attribute extraction, price-tag OCR, and multi-item OOTD mirror selfie matching.
- **Gemini Audio + Google Search Grounding:** Hands-free conversational styling grounded in real-time weather and occasion context.
- **Google Cloud Run:** Live containerized web deployment.
- **Google Antigravity:** Agentic development and orchestration.

---

### 🔒 Security & Privacy
- All API keys and environment variables (`.env`) are excluded from version control and stored securely as runtime secrets on Google Cloud Run.

### 📄 License
This project is open-source under the **MIT License**.
