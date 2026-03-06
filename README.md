# Bitespeed Identity Reconciliation

A backend service to identify and keep track of a customer's identity across multiple purchases with different contact information.

## 🚀 Live Endpoint

```
POST https://YOUR-APP.onrender.com/identify
```

> Replace with your deployed URL after hosting on Render.

---

## 📋 Problem Statement

FluxKart.com customers (like Doc Brown) use different emails and phone numbers per order. This service links all those orders back to the same person by reconciling contact identities in a relational database.

---

## 🛠️ Tech Stack

- **Runtime**: Node.js with TypeScript
- **Framework**: Express.js
- **Database**: PostgreSQL
- **ORM**: Prisma
- **Hosting**: Render.com (free tier)

---

## 📐 Database Schema

```prisma
model Contact {
  id             Int       @id @default(autoincrement())
  phoneNumber    String?
  email          String?
  linkedId       Int?      // ID of the primary contact this is linked to
  linkPrecedence String    // "primary" | "secondary"
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt
  deletedAt      DateTime?
}
```

---

## 🔗 API Reference

### `POST /identify`

Identifies and consolidates a contact based on email and/or phone number.

**Request Body:**
```json
{
  "email": "string (optional)",
  "phoneNumber": "string (optional)"
}
```
> At least one of `email` or `phoneNumber` must be provided.

**Response (200 OK):**
```json
{
  "contact": {
    "primaryContatctId": 1,
    "emails": ["primary@email.com", "secondary@email.com"],
    "phoneNumbers": ["123456", "789012"],
    "secondaryContactIds": [2, 3]
  }
}
```

---

## 🧠 Core Logic

### 1. No existing contacts → Create new primary
If no contacts match the incoming email/phone, create a new `primary` contact.

### 2. Match found, new info → Create secondary
If the request matches an existing contact but introduces new email/phone, create a `secondary` contact linked to the primary.

### 3. Two clusters merge → Demote newer primary
If the request links two previously separate contact clusters (e.g., email matches cluster A, phone matches cluster B), the newer primary gets demoted to secondary, and all contacts re-link to the oldest primary.

### 4. Exact match, no new info → Return existing consolidated contact
No new rows created; just return the consolidated view.

---

## 🧪 Example Scenarios

### Scenario 1 — New customer
```json
// Request
{ "email": "lorraine@hillvalley.edu", "phoneNumber": "123456" }

// Response
{
  "contact": {
    "primaryContatctId": 1,
    "emails": ["lorraine@hillvalley.edu"],
    "phoneNumbers": ["123456"],
    "secondaryContactIds": []
  }
}
```

### Scenario 2 — Returning customer with new email
```json
// Request
{ "email": "mcfly@hillvalley.edu", "phoneNumber": "123456" }

// Response
{
  "contact": {
    "primaryContatctId": 1,
    "emails": ["lorraine@hillvalley.edu", "mcfly@hillvalley.edu"],
    "phoneNumbers": ["123456"],
    "secondaryContactIds": [23]
  }
}
```

### Scenario 3 — Two clusters merging
```json
// Request (links two previously separate primaries)
{ "email": "george@hillvalley.edu", "phoneNumber": "717171" }

// Response (older primary wins)
{
  "contact": {
    "primaryContatctId": 11,
    "emails": ["george@hillvalley.edu", "biffsucks@hillvalley.edu"],
    "phoneNumbers": ["919191", "717171"],
    "secondaryContactIds": [27]
  }
}
```

---

## 🏃 Running Locally

### Prerequisites
- Node.js 18+
- PostgreSQL database

### Setup

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/bitespeed-identity-reconciliation
cd bitespeed-identity-reconciliation

# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your DATABASE_URL

# Run database migrations
npx prisma migrate deploy

# Generate Prisma client
npx prisma generate

# Start development server
npm run dev

# Or build and start production
npm run build && npm start
```

The server will start on `http://localhost:3000`.

---

## ☁️ Deploying to Render

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) and create a **New Web Service**
3. Connect your GitHub repo
4. Set the following:
   - **Build Command**: `npm install && npx prisma generate && npm run build`
   - **Start Command**: `npx prisma migrate deploy && node dist/index.js`
5. Add a **PostgreSQL** database on Render and copy the **Internal Database URL** to an env var named `DATABASE_URL`
6. Deploy!

---

## 📁 Project Structure

```
bitespeed/
├── src/
│   └── index.ts          # Express app + /identify endpoint logic
├── prisma/
│   ├── schema.prisma     # Database schema
│   └── migrations/       # SQL migrations
├── .env.example          # Environment variable template
├── .gitignore
├── Dockerfile
├── package.json
├── tsconfig.json
└── README.md
```
