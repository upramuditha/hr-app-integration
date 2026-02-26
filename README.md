# ADMS-HRAPP Integration Backend

A production-ready Node.js backend service that integrates fingerprint (biometric) attendance machines (ADMS) with the HRAPP Attendance API.

## 🚀 Features

- **ADMS Webhook Receiver** - Receives punch data from ZKTeco fingerprint devices via ADMS middleware
- **HRAPP Integration** - Submits attendance to HRAPP using GraphQL queries
- **Employee ID Mapping** - Maps ADMS employee IDs to HRAPP biometric integration IDs
- **Monday.com Integration** - Uses Monday.com as the data layer for:
  - Employee mappings
  - Failed record tracking
  - Attendance logging
- **Automatic Retry** - Scheduled retry for failed records
- **Comprehensive Logging** - Winston-based structured logging

## 📋 Prerequisites

- Node.js 18.x or later
- Monday.com account with API access
- HRAPP API credentials (ORG_CODE, API_KEY, SECRET_KEY)
- ADMS system configured by VFT Technologies

## 🛠️ Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Copy the example environment file and update with your credentials:

```bash
cp .env.example .env
```

Edit `.env` with your actual values:

```env
# Server Configuration
PORT=3000
HTTPS_PORT=3443

# Domain Configuration
# If you have a domain, set it here (e.g., api.yourdomain.com or yourdomain.com:3000)
# Leave empty to use SERVER_IP
DOMAIN=api.yourdomain.com
# or for local network: DOMAIN=10.0.0.100

# Use HTTPS for webhook URLs (true/false)
USE_HTTPS=false

# HRAPP Credentials
HRAPP_ORG_CODE=your_org_code
HRAPP_API_KEY=your_api_key
HRAPP_SECRET_KEY=your_secret_key

# Monday.com Configuration
MONDAY_API_TOKEN=your_monday_api_token
MONDAY_MAPPINGS_BOARD_ID=your_board_id
MONDAY_FAILED_RECORDS_BOARD_ID=your_board_id
MONDAY_ATTENDANCE_LOG_BOARD_ID=your_board_id
```

#### Domain Configuration Options

The webhook URL will be automatically generated based on your configuration:

- **With Domain**: Set `DOMAIN=api.yourdomain.com`
  - Webhook URL: `http://api.yourdomain.com:3000/webhook/attendance`
  
- **With Domain and Port**: Set `DOMAIN=yourdomain.com:8080`
  - Webhook URL: `http://yourdomain.com:8080/webhook/attendance`
  
- **Without Domain**: Leave `DOMAIN` empty, set `SERVER_IP=10.0.0.100`
  - Webhook URL: `http://10.0.0.100:3000/webhook/attendance`
  
- **With HTTPS**: Set `USE_HTTPS=true`
  - Webhook URL: `https://api.yourdomain.com:3443/webhook/attendance`

### 3. Create Monday.com Boards

Create three boards in Monday.com:

#### Employee Mappings Board
| Column Title | Column Type |
|--------------|-------------|
| Name | Text (default) |
| ADMS ID | Text |
| HRAPP ID | Text |
| Machine ID | Text |
| Status | Status |
| Last Sync | Date |

#### Failed Records Board
| Column Title | Column Type |
|--------------|-------------|
| Name | Text (default) |
| ADMS Employee ID | Text |
| HRAPP Employee ID | Text |
| Punch Time | Date |
| Punch Type | Status |
| Machine ID | Text |
| Error Reason | Long Text |
| Retry Count | Numbers |
| Status | Status |
| Last Retry | Date |

#### Attendance Log Board
| Column Title | Column Type |
|--------------|-------------|
| Name | Text (default) |
| Employee Name | Text |
| ADMS ID | Text |
| HRAPP ID | Text |
| Punch Time | Date |
| Punch Type | Status |
| Machine ID | Text |
| HRAPP Response | Status |
| Processed At | Date |

### 4. Start the Server

```bash
# Development mode (with auto-reload)
npm run dev

# Production mode
npm start
```

## 📡 API Endpoints

### Webhook

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/webhook/attendance` | Receive ADMS punch data |

### Attendance Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/attendance/sync` | Manual attendance import |
| GET | `/api/attendance/failed` | List failed records |
| POST | `/api/attendance/retry` | Retry failed records |

### Mapping Management

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/mappings` | List employee mappings |
| POST | `/api/mappings/sync` | Sync mappings from HRAPP |
| POST | `/api/mappings/refresh` | Refresh mapping cache |

### Health Checks

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Basic health check |
| GET | `/health/ready` | Readiness check |
| GET | `/health/status` | Detailed status |

## 📥 ADMS Webhook Format

The ADMS system sends data in this format:

```json
[
  {
    "EmpId": "20",
    "AttTime": "2024-01-08 16:58:03",
    "CheckingStatus": "0",
    "VerifyType": "1",
    "DeviceID": "CLXK221260271"
  }
]
```

| Field | Description |
|-------|-------------|
| EmpId | Employee ID on fingerprint device |
| AttTime | Attendance timestamp |
| CheckingStatus | 0 = Check-in, 1 = Check-out |
| VerifyType | Verification method |
| DeviceID | Device serial number |

## 🔄 Data Flow

```
ADMS Device → Webhook → Normalize → Map IDs → HRAPP API
                                        ↓
                                  Monday.com
                                  (Logs & Failed Records)
```

## ⚠️ Important Notes

### GraphQL Query vs Mutation

HRAPP uses **GraphQL queries** for attendance import, NOT mutations. This is intentional and documented in HRAPP's API specification. Do not change the queries to mutations.

### Attendance Status Codes

| ADMS Status | HRAPP Status | Meaning |
|-------------|--------------|---------|
| 0 | 91 | Check-in |
| 1 | 92 | Check-out |

### HRAPP Response Handling

- `data: []` - All records imported successfully
- `data: [1, 2, ...]` - IDs of rejected records
- Success message does not guarantee all records were saved

## 📁 Project Structure

```
src/
├── config/
│   ├── env.js           # Environment configuration
│   ├── hrapp.js         # HRAPP API configuration
│   └── monday.js        # Monday.com configuration
├── controllers/
│   └── attendanceController.js
├── routes/
│   ├── attendanceRoutes.js
│   └── healthRoutes.js
├── services/
│   ├── admsService.js      # ADMS data normalization
│   ├── hrappService.js     # HRAPP API integration
│   ├── mappingService.js   # Employee ID mapping
│   ├── mondayService.js    # Monday.com integration
│   ├── retryService.js     # Failed record retry
│   └── tokenService.js     # OAuth token management
├── utils/
│   ├── dateUtil.js         # Date formatting
│   └── logger.js           # Winston logger
├── app.js                  # Express application
└── server.js               # Server entry point
```

## 🧪 Testing

### Test Webhook

```bash
curl -X POST http://localhost:3000/webhook/attendance \
  -H "Content-Type: application/json" \
  -d '[
    {
      "EmpId": "001",
      "AttTime": "2025-01-05 09:00:00",
      "CheckingStatus": "0",
      "VerifyType": "1",
      "DeviceID": "CLXK221260271"
    }
  ]'
```

### Health Check

```bash
curl http://localhost:3000/health
```

## 📝 Logging

Logs are written to:
- `logs/combined.log` - All logs
- `logs/error.log` - Errors only
- Console output (in development)

## 🔧 Configuration

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| PORT | No | Server port (default: 3000) |
| NODE_ENV | No | Environment (development/production) |
| HRAPP_ORG_CODE | Yes | HRAPP organization code |
| HRAPP_API_KEY | Yes | HRAPP API key |
| HRAPP_SECRET_KEY | Yes | HRAPP secret key |
| MONDAY_API_TOKEN | Yes | Monday.com API token |
| MONDAY_MAPPINGS_BOARD_ID | Yes | Mappings board ID |
| MONDAY_FAILED_RECORDS_BOARD_ID | No | Failed records board ID |
| MONDAY_ATTENDANCE_LOG_BOARD_ID | No | Attendance log board ID |
| RETRY_INTERVAL_MINUTES | No | Retry interval (default: 30) |
| MAX_RETRY_ATTEMPTS | No | Max retries (default: 5) |

## 📄 License

ISC
