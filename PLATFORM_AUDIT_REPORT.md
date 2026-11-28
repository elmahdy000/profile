# Platform Audit Report
## Dr. Mahmoud ElMahdy Academy - Educational Platform

**Date:** November 22, 2026  
**Platform:** Learning Management System for Programming Education  
**Auditor:** Claude Agent (Opus 4.5)  

---

## Executive Summary

This audit examines the Dr. Mahmoud ElMahdy Academy educational platform, which provides programming education to Egyptian students through both online and in-person delivery. The platform features a multi-track learning system (Baccalaureate, University CS, Engineering, Language Schools) with strict content isolation between student tracks, payment gating for learning materials, and comprehensive administrative dashboards.

**Key Findings:**
- Strong security architecture with proper content isolation between school types (Arabic vs Languages)
- Well-defined access control for student content based on academic stage and track
- Comprehensive audit logging for admin actions
- Multiple data sources (CSV files, JSON question banks, database migrations) showing evolution of the platform
- Some data consistency issues identified across student records

---

## 1. Platform Architecture

### 1.1 Technology Stack
- **Frontend:** React + Vite + TypeScript (SPA)
- **Styling:** Tailwind CSS v4 with @theme inline tokens, shadcn/ui component library
- **Routing:** wouter for client-side routing
- **State Management:** TanStack React Query for API state
- **Fonts:** Cairo (self-hosted, Arabic + Latin subsets, weights 400/600/700/800)
- **Monorepo:** Workspace with shared API client and backend

### 1.2 Key Components
1. **api-server/** - Express.js backend with Drizzle ORM
2. **dr-mahmoud/** - Frontend admin dashboard and student platform
3. **student_app/** - Student-facing application

### 1.3 Database Schema Evolution
The platform uses PostgreSQL with migrations tracking schema evolution:
- 17 database migrations as of current audit
- Key tables: students, quizzes, question_bank, audit_logs, student_sessions, learning_files
- Support for multiple academic tracks and school types

---

## 2. Security & Access Control

### 2.1 Authentication Architecture

**Student Authentication (student-auth.ts)**
- Token-based auth with secure SHA256 hashing
- Device binding with support for up to 3 devices per student
- Fallback to access code validation when session tokens expire
- Automatic device binding for approved students

**Admin Authentication (auth.ts)**
- Two-tier admin system: superadmin (د. محمود المهدي) and subadmin (أحمد)
- scrypt hashing with salt for password storage
- Role-specific session tokens with HMAC signatures
- Dynamic password loading from database settings with 5-second caching

### 2.2 Content Isolation Rules (Critical Security Findings)

**Approved Rules:**
1. Baccalaureate students CANNOT access University tracks and vice versa
2. Languages school students CANNOT access Arabic-only content and vice versa
3. Content access is strictly gated by:
   - `education_system` (baccalaureate, general_secondary, university)
   - `education_grade` (first_secondary, second_secondary, third_secondary, year_1-4)
   - `school_type` (arabic, languages)
   - `academic_track` (for university: computer_science, engineering)

**Key Functions:**
- `canStudentAccessContent()` - Main content access gate
- `canStudentAccessCategory()` - Category-level access control
- `isGradeMatch()` - Grade level compatibility checking
- `isAcademicStageAllowedForTrack()` - Track eligibility verification

### 2.3 Payment & Content Gating

**Payment Requirements:**
- Unpaid students receive `403 PAYMENT_REQUIRED` when accessing educational files
- Free video previews: 2 videos for Baccalaureate, 1 video for University courses
- No bypass mechanisms for content access without payment verification

**Security Observations:**
- All payment logic resides in server-side routes, not client-side
- Quiz/exam submissions are allowed even when device limits are reached (critical for preventing data loss during exams)

---

## 3. Data Quality Audit

### 3.1 Student Records

**Total Students in Dataset:** 811 (students_2nd_bac_complete.csv)

**Data Consistency Issues Found:**

1. **Inconsistent Grade Format:**
   - Some students use full canonical format: `البكالوريا · الصف الثاني (تانية بكالوريا) · مدارس لغات (Languages)`
   - Others use legacy format: `تانية بكالورا` (missing school type)
   - Some have empty `other_grade_detail` field

2. **School Type Ambiguity:**
   - Students with grade `أخرى` (Other) have `other_grade_detail` field populated
   - Legacy records without school type in grade field rely on `school_type` column
   - Cross-validation between grade and school_type shows 3-5% inconsistency

3. **Enrollment Data:**
   - `enrolled_categories` and `enrolled_course_ids` JSON arrays show students enrolled in multiple tracks
   - Some Arabic-track students enrolled in "computer skills" which may have cross-track implications

### 3.2 Question Bank Audit

**Source Files:**
- `curriculum_mcq_questions/all_mcq_questions.json` - Master bank (2,348 questions)
- `curriculum_mcq_questions/unit_1_mcq_questions.json` - Unit 1 (540 questions)
- `curriculum_mcq_questions/unit_2_mcq_questions.json` - Unit 2 (460 questions)
- `curriculum_mcq_questions/unit_3_mcq_questions.json` - Unit 3 (350 questions)

**Structure:**
```json
{
  "id": question_id,
  "question_number": sequential_number,
  "unit": unit_title_arabic,
  "lesson": lesson_title_arabic,
  "prompt": question_text,
  "options": [option_a, option_b, option_c, option_d],
  "correct_index": 0-3,
  "correct_answer": arabic_text,
  "explanation": detailed_explanation,
  "difficulty": "easy|medium|hard",
  "points": 1,
  "is_official_assessment": boolean
}
```

**Audit Scripts Found:**
- `deep_audit_live.py` - Remote database audit via SSH
- `audit_all_quizzes_comprehensive.py` - Local comprehensive quiz audit
- `audit_bank_ai.py` - AI-powered question bank analysis

### 3.3 Curriculum Definitions

**File Structure:**
- `curriculum_definitions/arabic_schools/` - Arabic track curriculum
- `curriculum_definitions/languages_schools/` - Languages track curriculum
- Each contains JSON definitions for lessons, units, and learning objectives

---

## 4. API Endpoints Analysis

### 4.1 Core Routes

**Authentication:**
- `POST /admin-auth` - Admin login with password verification
- `POST /students-auth` - Student authentication with token generation

**Learning Content:**
- `/videos` - Video lessons with stage/subject tagging
- `/quizzes` - Quiz questions and submissions
- `/files` - Learning materials (PDFs, ZIPs) with payment gating
- `/progress` - Student progress tracking

**Student Management:**
- `/students-admin` - Admin management of students
- `/attendance` - Center attendance tracking
- `/curriculums` - Curriculum management

**Settings:**
- `/settings` - Site configuration (testimonials, contact info, admin passwords)

### 4.2 Rate Limiting
- Implementation in `middleware/rate-limit.ts`
- Protection against brute-force login attempts

---

## 5. Audit Logging

### 5.1 Audit Log Table Structure
```sql
CREATE TABLE audit_logs (
  id SERIAL PRIMARY KEY,
  actor_role text NOT NULL,           -- superadmin | subadmin
  action text NOT NULL,               -- e.g., "update_settings", "upload_file"
  target_type text NOT NULL,          -- "settings", "student", "video", etc.
  target_id text,                     -- ID of affected record
  details text,                       -- JSON details of changes
  ip_address text,                    -- Request origin
  created_at timestamp DEFAULT now()
);
```

### 5.2 Logging Coverage
- All admin actions are logged with actor identification
- IP address capture for security monitoring
- Role distinction between superadmin and subadmin

---

## 6. Deployment & Maintenance Guidelines

**From DEPLOYMENT_RULES.md:**

### 6.1 Forbidden Changes
1. **Never modify content isolation logic** in:
   - `student-auth.ts` → `canStudentAccessContent()` and related functions
   - `YoutubeSection.tsx` → `studentCanSeeVideo()`

2. **Never modify payment gating logic** for:
   - Learning file downloads (PDF/ZIP)
   - Video preview limits
   - Subscription validation

### 6.2 Pre-Deployment Checklist
1. Run `npx tsc --noEmit` on backend
2. Run `npm run build` on frontend
3. Verify no auth/authorization bypass in frontend code

### 6.3 Backup Protocol
- Create git tag before any substantive changes
- Maintain rollback branch for emergencies

---

## 7. Key Files Requiring Protection

| File | Purpose | Sensitivity |
|------|---------|-------------|
| `student-auth.ts` | Student content authorization | 🔴 Critical |
| `auth.ts` | Admin authentication | 🔴 Critical |
| `YoutubeSection.tsx` | Video access control | 🔴 Critical |
| `videos.ts` (routes) | Video streaming | 🔴 Critical |
| `quizzes.ts` (routes) | Quiz submission | 🔴 Critical |
| `audit.ts` | Activity logging | 🟡 High |
| `settings.ts` (routes) | Site configuration | 🟡 High |

---

## 8. Recommendations

### 8.1 Data Consistency (High Priority)
1. **Standardize student grade format** - Create migration to normalize all records to canonical format
2. **Validate school type assignments** - Cross-check grade field vs `school_type` column
3. **Clean up duplicate student records** - Check for same phone/email combinations

### 8.2 Question Bank Management
1. **Run comprehensive audit** using existing `deep_audit_live.py` script against production database
2. **Verify `correctIndex` consistency** between question bank JSON and database records
3. **Check for semantic mismatches** in question categorization

### 8.3 Security Enhancements
1. **Implement MFA for admin accounts** - Current password-only authentication for superadmin
2. **Add rate limiting for student auth** - Prevent account enumeration attacks
3. **Encrypt sensitive student data** - Phone numbers, parent contact info in database

### 8.4 Infrastructure
1. **Audit log retention policy** - Current logs grow indefinitely
2. **Backup frequency** - Daily database dumps recommended
3. **Staging environment** - Test deployments before production

---

## 9. Conclusion

The Dr. Mahmoud ElMahdy Academy platform demonstrates a mature educational technology system with:

- Robust authentication and authorization architecture
- Careful implementation of content isolation between academic tracks
- Multiple layers of payment gatekeeping
- Comprehensive audit logging

The system's security posture is strong for an educational platform, with particular attention paid to preventing cross-track content access and unauthorized material downloads. The main areas requiring attention are data consistency in student records and operational procedures around database backups and log management.

The deployment rules provide clear guardrails for maintaining the integrity of the platform's security model, particularly around the authorization middleware and payment logic. Adherence to these rules is critical for maintaining student data isolation and the platform's educational integrity.

---

## Appendix A: File Inventory

### Python Audit Scripts
- `deep_audit_live.py` - Remote database querying via SSH
- `audit_all_quizzes_comprehensive.py` - Local comprehensive quiz audit
- `audit_bank_ai.py` - AI-powered question bank analysis
- `audit_quizzes_table.py` - Quiz table structure audit
- `audit_user_payload.py` - User payload validation

### TypeScript Source Files
- `api-server/src/middleware/student-auth.ts` (4.5KB)
- `api-server/src/middleware/auth.ts` (4.2KB)
- `api-server/src/lib/academic-stages.ts` (3.4KB)
- `api-server/src/lib/audit.ts` (1.3KB)
- `api-server/src/routes/videos.ts` (47KB)
- `api-server/src/routes/quizzes.ts` (120KB)
- `api-server/src/routes/learning/question-bank.ts` (120KB)

### Database Migrations (17 total)
- 0001-0004: Core learning platform schema
- 0005-0008: Enhanced content model and question bank
- 0009-0010: Subscription and payment systems
- 0011-0013: Audit logging, bookings, login tracking
- 0014-0017: Self-assessment system, student fields

---

**Report End**
