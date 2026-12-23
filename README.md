# Image Upload & Validation

Upload photos and they get sorted into **Accepted** and **Rejected** automatically, with the reason for each rejection.

**Tech:** React (Vite), Node.js + Express, PostgreSQL + Prisma, sharp, face-api

## How to run

You need Node 20+ and PostgreSQL.

**Backend**
```bash
cd backend
cp .env.example .env        # add your DATABASE_URL
npm install
npx prisma migrate deploy
npm run dev                 # runs on http://localhost:4000
```

**Frontend**
```bash
cd frontend
npm install
npm run dev                 # open http://localhost:5173
```

Run tests with `cd backend && npm test`.

## How it works

1. The user selects or drags photos. The frontend checks the file type (JPG, PNG, HEIC) and size first.
2. Each file is uploaded to `POST /api/images`. The backend checks the real file type, saves the file and returns right away with status `PROCESSING`.
3. A background worker validates the image and marks it `ACCEPTED` or `REJECTED`.
4. The result is sent to the browser live using Server-Sent Events, and the photo moves to the right section.

## Validation rules

| Rule | How it is checked |
|---|---|
| Wrong format | Real file type is read from the file bytes, not from the extension |
| Too small | Minimum 512×512 px and 20 KB |
| Too similar | Perceptual hash (dHash) compared with already accepted photos |
| Blurry | Laplacian variance, measured on the face area |
| Face too small | Face must cover at least 4% of the photo |
| Multiple faces | More than one face is rejected |
| No face | Rejected, because the photo should show a face |

HEIC photos are converted to JPEG on the server. All limits can be changed in `.env`.

## Storage

Files are saved on local disk by default (`backend/uploads`). To use Amazon S3, set `STORAGE_DRIVER=s3` and fill in the S3 values in `.env`.

## API

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/images` | Upload images (field name `images`) |
| GET | `/api/images` | List images (`status`, `limit`, `cursor` filters) |
| GET | `/api/images/:id` | Get one image |
| GET | `/api/images/:id/file` | Get the image file (`variant=thumb` or `processed`) |
| DELETE | `/api/images/:id` | Delete an image |
| GET | `/api/events` | Live status updates (SSE) |

Each request sends an `X-Session-Id` header so every user only sees their own images.

## Future improvements

- Upload files directly to S3
- Use Redis / BullMQ for the job queue
- Add user login
