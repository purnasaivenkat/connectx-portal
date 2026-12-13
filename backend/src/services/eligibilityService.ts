export interface DriveEligibilityRules {
  min_cgpa: number;
  max_backlogs: number;
  min_tenth_percent?: number | null;
  min_twelfth_percent?: number | null;
  allowed_batches: string[];
  target_department?: string | null;
  allow_already_placed: boolean;
}

export interface StudentEligibilityCandidate {
  batch: string;
  department?: string | null;
  branch?: string | null;
  cgpa: number;
  active_backlogs: number;
  tenth_percent?: number | null;
  twelfth_percent?: number | null;
  placement_status: string;
  verification_status?: string;
}

export interface EligibilityEvaluationResult {
  eligible: boolean;
  reasons: string[];
}

export function evaluateStudentEligibility(
  student: StudentEligibilityCandidate,
  drive: DriveEligibilityRules
): EligibilityEvaluationResult {
  const reasons: string[] = [];

  if (student.placement_status === 'opted_out') {
    reasons.push('Student has opted out of campus placements');
  }

  if (
    !drive.allow_already_placed &&
    (student.placement_status === 'placed_dream' || student.placement_status === 'placed_core')
  ) {
    reasons.push('Already placed students are not eligible for this slot');
  }

  if (
    Array.isArray(drive.allowed_batches) &&
    drive.allowed_batches.length > 0 &&
    !drive.allowed_batches.includes(student.batch)
  ) {
    reasons.push(`Batch ${student.batch} is not in allowed cohorts (${drive.allowed_batches.join(', ')})`);
  }

  if (drive.target_department && drive.target_department !== 'ALL') {
    const stuDept = (student.department || student.branch || '').trim().toLowerCase();
    if (!stuDept || stuDept !== drive.target_department.trim().toLowerCase()) {
      reasons.push(
        `Department ${student.department || student.branch || 'Unspecified'} does not match ${drive.target_department}`
      );
    }
  }

  const cgpa = Number(student.cgpa ?? 0);
  const minCgpa = Number(drive.min_cgpa ?? 0);
  if (cgpa < minCgpa) {
    reasons.push(`CGPA ${cgpa.toFixed(2)} is below minimum ${minCgpa.toFixed(2)}`);
  }

  const backlogs = Number(student.active_backlogs ?? 0);
  const maxBacklogs = Number(drive.max_backlogs ?? 0);
  if (backlogs > maxBacklogs) {
    reasons.push(`Active backlogs (${backlogs}) exceed limit (${maxBacklogs})`);
  }

  if (drive.min_tenth_percent !== null && drive.min_tenth_percent !== undefined && Number(drive.min_tenth_percent) > 0) {
    const tenth = Number(student.tenth_percent ?? 0);
    if (tenth < Number(drive.min_tenth_percent)) {
      reasons.push(`10th percentage (${tenth}%) is below minimum ${drive.min_tenth_percent}%`);
    }
  }

  if (drive.min_twelfth_percent !== null && drive.min_twelfth_percent !== undefined && Number(drive.min_twelfth_percent) > 0) {
    const twelfth = Number(student.twelfth_percent ?? 0);
    if (twelfth < Number(drive.min_twelfth_percent)) {
      reasons.push(`12th percentage (${twelfth}%) is below minimum ${drive.min_twelfth_percent}%`);
    }
  }

  return {
    eligible: reasons.length === 0,
    reasons,
  };
}
