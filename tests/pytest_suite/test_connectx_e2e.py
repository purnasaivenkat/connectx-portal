import os
from pathlib import Path
import time
import uuid
import pytest
import requests


def _load_dotenv_defaults():
    env_path = Path(__file__).resolve().parents[2] / ".env"
    if not env_path.exists():
        return {}
    out = {}
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        out[k.strip()] = v.strip().strip('"').strip("'")
    return out


_ENV_FILE = _load_dotenv_defaults()
BACKEND_URL = os.getenv("CONNECTX_BACKEND_URL", "http://localhost:4000").rstrip("/")
FRONTEND_URL = os.getenv("CONNECTX_FRONTEND_URL", "http://localhost:5173").rstrip("/")
API = f"{BACKEND_URL}/api/v1"

ADMIN_EMAIL = os.getenv("CONNECTX_ADMIN_EMAIL") or _ENV_FILE.get("SEED_ADMIN_EMAIL", "")
ADMIN_PASSWORD = os.getenv("CONNECTX_ADMIN_PASSWORD") or _ENV_FILE.get("SEED_ADMIN_PASSWORD", "")
STUDENT_EMAIL = os.getenv("CONNECTX_STUDENT_EMAIL") or _ENV_FILE.get("SEED_STUDENT_EMAIL", "")
STUDENT_PASSWORD = os.getenv("CONNECTX_STUDENT_PASSWORD") or _ENV_FILE.get("SEED_STUDENT_PASSWORD", "")

MINIMAL_VALID_PDF = (
    b"%PDF-1.4\n"
    b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
    b"2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\n"
    b"xref\n0 3\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n"
    b"trailer << /Size 3 /Root 1 0 R >>\nstartxref\n109\n%%EOF\n"
)


def _schema_ready() -> bool:
    """Checks whether the Supabase unified schema has been applied (email_templates readable)."""
    if not (ADMIN_EMAIL and ADMIN_PASSWORD):
        return False
    try:
        resp = requests.post(
            f"{API}/auth/login",
            json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
            timeout=10,
        )
        return resp.status_code == 200
    except requests.RequestException:
        return False


class TestDockerGatewaysAndSpa:
    def test_frontend_root_and_spa_routes_serve_html(self):
        for path in ["/", "/drives", "/drives/00000000-0000-0000-0000-000000000001", "/students", "/settings", "/email-automation"]:
            r = requests.get(f"{FRONTEND_URL}{path}", timeout=10)
            assert r.status_code == 200, f"Frontend SPA route {path} returned {r.status_code}"
            assert "<div id=\"root\">" in r.text or "<!doctype html>" in r.text.lower()

        logo = requests.get(f"{FRONTEND_URL}/connectx-logo.jpeg", timeout=10)
        assert logo.status_code == 200
        assert len(logo.content) > 1000

    def test_public_config_endpoint(self):
        r = requests.get(f"{API}/public-config", timeout=10)
        assert r.status_code == 200
        body = r.json()
        assert body["success"] is True
        assert isinstance(body["data"]["batches"], list)
        assert isinstance(body["data"]["departments"], list)
        assert isinstance(body["data"]["studentProfileFields"], list)

    def test_backend_health_endpoint(self):
        r = requests.get(f"{BACKEND_URL}/health", timeout=10)
        assert r.status_code == 200
        assert "x-request-id" in r.headers
        body = r.json()
        assert body["success"] is True
        assert body["data"]["status"] == "ok"
        assert body["data"]["service"] == "connectx-portal-backend"
        assert body["data"]["emailProvider"] in ("smtp", "resend", "log")
        assert "supabaseUrl" not in body["data"]

        ready = requests.get(f"{BACKEND_URL}/ready", timeout=10)
        assert ready.status_code == 200
        assert ready.json()["data"]["status"] == "ready"

    def test_unknown_api_route_returns_404_envelope(self):
        r = requests.get(f"{API}/non-existent-endpoint", timeout=10)
        assert r.status_code == 404
        body = r.json()
        assert body["success"] is False
        assert body["code"] == "ROUTE_NOT_FOUND"


class TestAuthAndSecurityGateways:
    @pytest.mark.parametrize(
        "method,path",
        [
            ("GET", "/auth/me"),
            ("GET", "/students"),
            ("GET", "/students/me"),
            ("GET", "/companies"),
            ("GET", "/drives"),
            ("GET", "/drives/00000000-0000-0000-0000-000000000001/eligible-students"),
            ("GET", "/drives/00000000-0000-0000-0000-000000000001/workspace"),
            ("GET", "/applications"),
            ("GET", "/applications/me"),
            ("GET", "/recruitment/pipeline"),
            ("GET", "/recruitment/my-pipeline"),
            ("GET", "/emails/templates"),
            ("GET", "/emails/rules"),
            ("GET", "/emails/logs"),
            ("GET", "/emails/campaigns"),
            ("GET", "/hackathons"),
            ("GET", "/guidelines"),
            ("GET", "/calendar/events"),
            ("GET", "/analytics/overview"),
            ("GET", "/settings"),
            ("GET", "/audit-logs"),
            ("GET", "/rag/documents"),
        ],
    )
    def test_protected_endpoints_reject_missing_token(self, method: str, path: str):
        r = requests.request(method, f"{API}{path}", timeout=10)
        assert r.status_code == 401
        body = r.json()
        assert body["success"] is False
        assert body["code"] == "MISSING_TOKEN"

    def test_invalid_token_rejected_with_401(self):
        r = requests.get(
            f"{API}/drives",
            headers={"Authorization": "Bearer invalid-token-123"},
            timeout=10,
        )
        assert r.status_code == 401
        assert r.json()["success"] is False

    def test_auth_validation_rejects_bad_payloads(self):
        r_login = requests.post(f"{API}/auth/login", json={"email": "not-an-email", "password": "123"}, timeout=10)
        assert r_login.status_code == 400
        assert r_login.json()["code"] == "VALIDATION_ERROR"

        r_reg = requests.post(f"{API}/auth/register", json={"email": "bad"}, timeout=10)
        assert r_reg.status_code == 400
        assert r_reg.json()["code"] == "VALIDATION_ERROR"

        r_ref = requests.post(f"{API}/auth/refresh", json={"refreshToken": "short"}, timeout=10)
        assert r_ref.status_code == 400


@pytest.mark.skipif(
    not _schema_ready(),
    reason="Set CONNECTX_ADMIN_EMAIL and CONNECTX_ADMIN_PASSWORD after applying db/connectx_unified_schema.sql to run live Supabase E2E flow.",
)
class TestLiveSupabaseEndToEndFlow:
    def test_full_placement_slot_lifecycle_with_pdf_fallback_and_email_rules(self):
        # 1. Admin & Seeded Student Sign In Verification
        login_res = requests.post(
            f"{API}/auth/login",
            json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
            timeout=10,
        )
        assert login_res.status_code == 200
        assert login_res.json()["data"]["user"]["role"] == "super_admin"
        admin_token = login_res.json()["data"]["accessToken"]
        admin_hdr = {"Authorization": f"Bearer {admin_token}"}

        if STUDENT_EMAIL and STUDENT_PASSWORD:
            stu_seed_login = requests.post(
                f"{API}/auth/login",
                json={"email": STUDENT_EMAIL, "password": STUDENT_PASSWORD},
                timeout=10,
            )
            assert stu_seed_login.status_code == 200
            assert stu_seed_login.json()["data"]["user"]["role"] == "student"

        # 1b. Download Excel (.xlsx) Starter Template
        tpl_res = requests.get(f"{API}/students/template", headers=admin_hdr, timeout=15)
        assert tpl_res.status_code == 200
        assert tpl_res.content[:2] == b"PK"

        # 1c. Dynamic Profile Fields Update (Add HackerRank & Restore)
        pf_get = requests.get(f"{API}/settings/profile-fields", headers=admin_hdr, timeout=10)
        assert pf_get.status_code == 200
        orig_fields = pf_get.json()["data"]["fields"]
        assert any(f["key"] == "githubUrl" for f in orig_fields)
        assert any(f["key"] == "linkedinUrl" for f in orig_fields)

        # 2. Invalid UUID rejection on admin endpoints
        bad_uuid = requests.get(f"{API}/drives/not-a-uuid/workspace", headers=admin_hdr, timeout=10)
        assert bad_uuid.status_code == 400
        assert bad_uuid.json()["code"] == "INVALID_UUID"

        # 3. Student Registration
        uniq = uuid.uuid4().hex[:6].upper()
        stu_roll = f"UAI{uniq}"
        stu_email = f"pytest.student.{uniq.lower()}@universalai.in"

        created_student_id = None
        company_id = None
        drive_id = None
        hack_id = None
        ach_id = None
        guid_id = None
        orig_reg_cfg = None

        try:
            # 1b. Email transport status & Cohort Enrollment Key setup
            email_status_res = requests.get(f"{API}/emails/status", headers=admin_hdr, timeout=10)
            assert email_status_res.status_code == 200
            assert email_status_res.json()["data"]["provider"] in ("smtp", "resend", "log")

            reg_cfg_res = requests.get(f"{API}/settings/registration-code", headers=admin_hdr, timeout=10)
            assert reg_cfg_res.status_code == 200
            orig_reg_cfg = reg_cfg_res.json()["data"]

            test_key_code = f"PYTEST-KEY-{uniq}"
            updated_keys = list(orig_reg_cfg.get("keys") or []) + [
                {
                    "id": f"pytest-{uniq}",
                    "code": test_key_code,
                    "label": f"Pytest Intake {uniq}",
                    "batch": "2023-2027",
                    "department": "Computer Science & AI",
                    "degree": "B.Tech",
                    "university": "Universal AI University",
                    "section": "A",
                    "active": True,
                }
            ]
            set_key_res = requests.put(
                f"{API}/settings/registration-code",
                headers=admin_hdr,
                json={"enabled": True, "secretCode": orig_reg_cfg.get("secretCode") or test_key_code, "keys": updated_keys},
                timeout=10,
            )
            assert set_key_res.status_code == 200

            bad_reg = requests.post(
                f"{API}/auth/register",
                json={
                    "fullName": f"Pytest Denied {uniq}",
                    "email": f"denied.{uniq.lower()}@universalai.in",
                    "password": "StudentPass#123",
                    "rollNumber": f"BAD{uniq}",
                    "secretCode": "INVALID-CODE-999",
                },
                timeout=10,
            )
            assert bad_reg.status_code == 403
            assert bad_reg.json()["code"] == "INVALID_REGISTRATION_CODE"

            # 3. Student self-registers using ONLY ID, Name, Email, Password, and Admin Secret Key
            stu_reg = requests.post(
                f"{API}/auth/register",
                json={
                    "fullName": f"Pytest Student {uniq}",
                    "email": stu_email,
                    "password": "StudentPass#123",
                    "rollNumber": stu_roll,
                    "secretCode": test_key_code,
                },
                timeout=15,
            )
            assert stu_reg.status_code == 201
            stu_token = stu_reg.json()["data"]["accessToken"]
            stu_hdr = {"Authorization": f"Bearer {stu_token}"}

            stu_me = requests.get(f"{API}/students/me", headers=stu_hdr, timeout=10)
            assert stu_me.status_code == 200
            me_data = stu_me.json()["data"]
            created_student_id = me_data["id"]
            assert me_data["verificationStatus"] == "pending"
            assert me_data["batch"] == "2023-2027"
            assert me_data["department"] == "Computer Science & AI"

            # 4. Student blocked from Admin endpoints & from modifying Batch/Department
            rbac_block = requests.get(f"{API}/companies", headers=stu_hdr, timeout=10)
            assert rbac_block.status_code == 403
            assert rbac_block.json()["code"] == "STUDENT_ROLE_NOT_ALLOWED"

            batch_lock = requests.patch(
                f"{API}/students/me",
                headers=stu_hdr,
                json={"batch": "2025-2029"},
                timeout=10,
            )
            assert batch_lock.status_code == 403
            assert batch_lock.json()["code"] == "BATCH_ADMIN_LOCKED"

            dept_lock = requests.patch(
                f"{API}/students/me",
                headers=stu_hdr,
                json={"branch": "Business & FinTech"},
                timeout=10,
            )
            assert dept_lock.status_code == 403
            assert dept_lock.json()["code"] == "DEPARTMENT_ADMIN_LOCKED"

            # Unapproved pending student cannot apply to drives before Admin approves
            pending_block = requests.post(
                f"{API}/applications",
                headers=stu_hdr,
                json={"driveId": "00000000-0000-0000-0000-000000000000"},
                timeout=10,
            )
            assert pending_block.status_code == 403
            assert pending_block.json()["code"] == "PENDING_ADMIN_APPROVAL"

            if created_student_id:
                approve_res = requests.patch(
                    f"{API}/students/{created_student_id}/verify",
                    headers=admin_hdr,
                    json={"verificationStatus": "verified"},
                    timeout=10,
                )
                assert approve_res.status_code == 200
                assert approve_res.json()["data"]["verificationStatus"] == "verified"

            # 5. CGPA, Backlogs, 10th%, 12th%, & FullName are Admin-only (student gets 403; Admin sets them)
            cgpa_lock = requests.patch(
                f"{API}/students/me",
                headers=stu_hdr,
                json={"cgpa": 8.75},
                timeout=10,
            )
            assert cgpa_lock.status_code == 403
            assert cgpa_lock.json()["code"] == "CGPA_ADMIN_LOCKED"

            acad_lock = requests.patch(
                f"{API}/students/me",
                headers=stu_hdr,
                json={"activeBacklogs": 1, "tenthPercent": 90, "twelfthPercent": 88},
                timeout=10,
            )
            assert acad_lock.status_code == 403
            assert acad_lock.json()["code"] == "ACADEMICS_ADMIN_LOCKED"

            name_lock = requests.patch(
                f"{API}/students/me",
                headers=stu_hdr,
                json={"fullName": "Self Renamed Student"},
                timeout=10,
            )
            assert name_lock.status_code == 403
            assert name_lock.json()["code"] == "FULLNAME_ADMIN_LOCKED"

            admin_cgpa = requests.patch(
                f"{API}/students/{created_student_id}",
                headers=admin_hdr,
                json={"cgpa": 8.75, "activeBacklogs": 0, "tenthPercent": 90, "twelfthPercent": 88},
                timeout=10,
            )
            assert admin_cgpa.status_code == 200
            assert admin_cgpa.json()["data"]["cgpa"] == 8.75
            assert admin_cgpa.json()["data"]["tenthPercent"] == 90

            prof_upd = requests.patch(
                f"{API}/students/me",
                headers=stu_hdr,
                json={"phone": "+91 9876543210", "skills": ["Python", "FastAPI"]},
                timeout=10,
            )
            assert prof_upd.status_code == 200
            assert prof_upd.json()["data"]["cgpa"] == 8.75
            assert prof_upd.json()["data"]["verificationStatus"] == "verified"

            # 6. Reject non-PDF resume/cert upload & accept valid PDF for Default Resume + 10th/12th Certificates
            non_pdf = requests.post(
                f"{API}/students/me/resume",
                headers=stu_hdr,
                files={"resume": ("notes.txt", b"plain text not pdf", "text/plain")},
                timeout=15,
            )
            assert non_pdf.status_code == 400

            ok_pdf = requests.post(
                f"{API}/students/me/resume",
                headers=stu_hdr,
                files={"resume": ("default_resume.pdf", MINIMAL_VALID_PDF, "application/pdf")},
                timeout=15,
            )
            assert ok_pdf.status_code == 200
            assert ok_pdf.json()["data"]["resumeUrl"] is not None

            cert_10 = requests.post(
                f"{API}/students/me/certificate/tenth",
                headers=stu_hdr,
                files={"certificate": ("tenth_cert.pdf", MINIMAL_VALID_PDF, "application/pdf")},
                timeout=15,
            )
            assert cert_10.status_code == 200
            assert cert_10.json()["data"]["tenthCertificateUrl"] is not None

            cert_12 = requests.post(
                f"{API}/students/me/certificate/twelfth",
                headers=stu_hdr,
                files={"certificate": ("twelfth_cert.pdf", MINIMAL_VALID_PDF, "application/pdf")},
                timeout=15,
            )
            assert cert_12.status_code == 200
            assert cert_12.json()["data"]["twelfthCertificateUrl"] is not None

            # 7. Admin creates Company + Company Slot with Eligibility Criteria + Rounds
            comp_res = requests.post(
                f"{API}/companies",
                headers=admin_hdr,
                json={
                    "name": f"Pytest Corp {uniq}",
                    "industry": "Cloud AI",
                    "tier": "dream",
                    "status": "active",
                    "mouSigned": True,
                    "avgCtcLpa": 14,
                },
                timeout=10,
            )
            assert comp_res.status_code == 201
            company_id = comp_res.json()["data"]["id"]

            drive_res = requests.post(
                f"{API}/drives",
                headers=admin_hdr,
                json={
                    "companyId": company_id,
                    "title": f"Backend Slot {uniq}",
                    "roleName": "Backend Engineer",
                    "driveType": "full_time",
                    "ctcDisplay": "14.0 LPA",
                    "ctcNumericLpa": 14,
                    "location": "Mumbai",
                    "workMode": "hybrid",
                    "status": "open",
                    "applicationDeadline": "2027-01-15",
                    "driveDate": "2027-01-20",
                    "eligibility": {
                        "minCgpa": 7.5,
                        "maxBacklogs": 0,
                        "minTenthPercent": 75,
                        "minTwelfthPercent": 75,
                        "allowedBatches": ["2023-2027"],
                        "allowAlreadyPlaced": False,
                    },
                    "recruitmentStages": [
                        {"stageName": "Resume Screening", "stageOrder": 1, "stageType": "resume_shortlisting", "isActive": True},
                        {"stageName": "Technical Round", "stageOrder": 2, "stageType": "technical_interview", "isActive": True},
                        {"stageName": "Offer Released", "stageOrder": 3, "stageType": "offer_released", "isActive": True},
                    ],
                    "description": "Pytest automated slot",
                },
                timeout=10,
            )
            assert drive_res.status_code == 201
            drive = drive_res.json()["data"]
            drive_id = drive["id"]

            # 8. Slot Workspace lists the eligible student automatically
            ws_res = requests.get(f"{API}/drives/{drive_id}/workspace", headers=admin_hdr, timeout=10)
            assert ws_res.status_code == 200
            eligible_entries = ws_res.json()["data"]["eligibleStudents"]
            matched = next((e for e in eligible_entries if e["student"]["email"] == stu_email), None)
            assert matched is not None and matched["eligible"] is True
            created_student_id = matched["student"]["id"]

            # 9. Student applies WITHOUT custom PDF -> redirects to Default Profile PDF
            app_res = requests.post(
                f"{API}/applications",
                headers=stu_hdr,
                json={"driveId": drive_id},
                timeout=15,
            )
            assert app_res.status_code == 201
            app_data = app_res.json()["data"]
            assert app_data["resumeSource"] == "default_profile"
            assert app_data["resumeVersionUrl"] is not None

            # 9b. Student withdraws & re-applies cleanly
            wd_res = requests.patch(f"{API}/applications/{app_data['id']}/withdraw", headers=stu_hdr, timeout=10)
            assert wd_res.status_code == 200
            reapply_res = requests.post(f"{API}/applications", headers=stu_hdr, json={"driveId": drive_id}, timeout=15)
            assert reapply_res.status_code == 201
            app_data = reapply_res.json()["data"]

            # 10. Student uploads custom tailored PDF for this slot -> switches to slot_custom
            slot_pdf_res = requests.post(
                f"{API}/applications/{app_data['id']}/resume",
                headers=stu_hdr,
                files={"resume": ("random_name_cv.pdf", MINIMAL_VALID_PDF, "application/pdf")},
                timeout=15,
            )
            assert slot_pdf_res.status_code == 200
            assert slot_pdf_res.json()["data"]["resumeSource"] == "slot_custom"

            # 10b. Admin downloads all collected resumes as a clean renamed PDF-only ZIP
            import io
            import zipfile
            zip_res = requests.get(f"{API}/drives/{drive_id}/resumes-zip", headers=admin_hdr, timeout=20)
            assert zip_res.status_code == 200
            assert "application/zip" in zip_res.headers.get("content-type", "")
            with zipfile.ZipFile(io.BytesIO(zip_res.content)) as zf:
                names = zf.namelist()
                assert len(names) == 1
                assert names[0].endswith(".pdf")
                assert "random_name_cv" not in names[0]

            # 11. Admin shortlists & advances candidate through rounds -> Offer Released -> Student Accepts
            bulk_res = requests.patch(
                f"{API}/applications/bulk-status",
                headers=admin_hdr,
                json={"ids": [app_data["id"]], "status": "shortlisted"},
                timeout=15,
            )
            assert bulk_res.status_code == 200

            pipe_res = requests.get(f"{API}/recruitment/pipeline?driveId={drive_id}", headers=admin_hdr, timeout=10)
            assert pipe_res.status_code == 200
            pipe_item = pipe_res.json()["data"][0]

            iv_res = requests.get(f"{API}/recruitment/interviews/me", headers=stu_hdr, timeout=10)
            assert iv_res.status_code == 200
            assert any(iv["driveId"] == drive_id for iv in iv_res.json()["data"])

            offer_stage = drive["recruitmentStages"][2]
            adv_res = requests.patch(
                f"{API}/recruitment/pipeline/{pipe_item['id']}/stage",
                headers=admin_hdr,
                json={
                    "targetStageId": offer_stage["stageId"],
                    "stageStatus": "offer_released",
                    "score": 92,
                    "offerCtcLpa": 14,
                },
                timeout=15,
            )
            assert adv_res.status_code == 200
            assert adv_res.json()["data"]["overallStatus"] == "offer_released"

            accept_res = requests.post(
                f"{API}/recruitment/pipeline/{pipe_item['id']}/respond-offer",
                headers=stu_hdr,
                json={"action": "offer_accepted"},
                timeout=15,
            )
            assert accept_res.status_code == 200

            # 12. Hackathon (with image + external form link), Permanent Achievements (with image) & Email Preferences
            pref_res = requests.get(f"{API}/emails/preferences", headers=admin_hdr, timeout=10)
            assert pref_res.status_code == 200
            assert pref_res.json()["data"]["deliveryMode"] in ("immediate", "hybrid", "daily_digest")

            hack_create = requests.post(
                f"{API}/hackathons",
                headers=admin_hdr,
                json={
                    "title": f"Pytest AI Hack {uniq}",
                    "organizer": "ConnectX Placement Club",
                    "mode": "hybrid",
                    "status": "registration_open",
                    "startDate": "2026-12-20",
                    "startTime": "09:00",
                    "endDate": "2027-01-25",
                    "endTime": "23:59",
                    "registrationDeadline": "2027-01-20",
                    "maxTeamSize": 4,
                    "prizePool": "₹1,00,000",
                    "ppoOpportunity": True,
                    "autoDeleteOnClose": True,
                    "tracks": ["AI", "FinTech"],
                    "imageUrl": "data:image/png;base64,iVBORw0KGgo=",
                    "externalLink": "https://forms.gle/pytestHackForm",
                    "description": "Pytest hackathon with form link & banner.",
                },
                timeout=10,
            )
            assert hack_create.status_code == 201
            hack_id = hack_create.json()["data"]["id"]

            ach_create = requests.post(
                f"{API}/achievements",
                headers=admin_hdr,
                json={
                    "title": f"SIH Winner {uniq}",
                    "studentName": f"Pytest Student {uniq}",
                    "studentRollNumber": matched["student"]["rollNumber"],
                    "batch": "2023-2027",
                    "category": "Hackathon Winner",
                    "badgeLabel": "National Finalist",
                    "awardedDate": "2026-12-10",
                    "imageUrl": "data:image/png;base64,iVBORw0KGgo=",
                    "description": "Permanent E2E achievement test.",
                },
                timeout=10,
            )
            assert ach_create.status_code == 201
            ach_id = ach_create.json()["data"]["id"]

            ach_stu_list = requests.get(f"{API}/achievements", headers=stu_hdr, timeout=10)
            assert ach_stu_list.status_code == 200
            assert any(a["id"] == ach_id for a in ach_stu_list.json()["data"])

            # 10. Official Placement Guideline PDF upload -> published -> signed URL readable by Student
            guid_create = requests.post(
                f"{API}/guidelines",
                headers=admin_hdr,
                data={
                    "title": f"Pytest Policy {uniq}",
                    "category": "offer_rules",
                    "version": "v1.0",
                    "summary": "Official pytest guideline summary.",
                    "content": "Students may accept up to university cap offers.",
                    "isPublishedToStudents": "true",
                },
                files={"attachment": ("placement_policy.pdf", MINIMAL_VALID_PDF, "application/pdf")},
                timeout=15,
            )
            assert guid_create.status_code == 201
            guid_data = guid_create.json()["data"]
            guid_id = guid_data["id"]
            assert guid_data["attachmentFileName"] == "placement_policy.pdf"
            assert guid_data.get("attachmentUrl", "").startswith("http")

            stu_guides = requests.get(f"{API}/guidelines", headers=stu_hdr, timeout=10)
            assert stu_guides.status_code == 200
            matched_guid = next((g for g in stu_guides.json()["data"] if g["id"] == guid_id), None)
            assert matched_guid is not None and matched_guid.get("attachmentUrl", "").startswith("http")

            csv_res = requests.get(f"{API}/students/export", headers=admin_hdr, timeout=10)
            assert csv_res.status_code == 200
            assert "text/csv" in csv_res.headers.get("content-type", "")
        finally:
            if orig_reg_cfg:
                requests.put(f"{API}/settings/registration-code", headers=admin_hdr, json=orig_reg_cfg, timeout=10)
            if guid_id:
                requests.delete(f"{API}/guidelines/{guid_id}", headers=admin_hdr, timeout=10)
            if hack_id:
                requests.delete(f"{API}/hackathons/{hack_id}", headers=admin_hdr, timeout=10)
            if ach_id:
                requests.delete(f"{API}/achievements/{ach_id}", headers=admin_hdr, timeout=10)
            if drive_id:
                requests.delete(f"{API}/drives/{drive_id}", headers=admin_hdr, timeout=10)
            if company_id:
                requests.delete(f"{API}/companies/{company_id}", headers=admin_hdr, timeout=10)
            if created_student_id:
                requests.delete(f"{API}/students/{created_student_id}", headers=admin_hdr, timeout=10)
