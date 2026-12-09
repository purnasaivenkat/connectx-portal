import type { AuthUser } from '@/types';

export interface MockUserAccount extends AuthUser {
  password: string;
}

export const MOCK_USERS: MockUserAccount[] = [
  {
    id: 'usr-admin-01',
    email: 'tpo.head@universalai.in',
    password: 'Password123!',
    fullName: 'TPO Head',
    role: 'super_admin',
    department: 'Training & Placement Cell',
    designation: 'Super Admin',
    avatarInitials: 'TH',
    lastLoginAt: new Date().toISOString(),
  },
  {
    id: 'usr-admin-02',
    email: 'placement.officer@universalai.in',
    password: 'Password123!',
    fullName: 'Placement Officer',
    role: 'placement_officer',
    department: 'Corporate Relations',
    designation: 'Placement Officer',
    avatarInitials: 'PO',
    lastLoginAt: new Date().toISOString(),
  },
  {
    id: 'usr-admin-03',
    email: 'coordinator@universalai.in',
    password: 'Password123!',
    fullName: 'Placement Coordinator',
    role: 'coordinator',
    department: 'Placement Cell',
    designation: 'Coordinator',
    avatarInitials: 'PC',
    lastLoginAt: new Date().toISOString(),
  },
  {
    id: 'usr-admin-04',
    email: 'faculty.viewer@universalai.in',
    password: 'Password123!',
    fullName: 'Faculty Viewer',
    role: 'faculty_viewer',
    department: 'Academic Affairs',
    designation: 'Faculty Viewer',
    avatarInitials: 'FV',
    lastLoginAt: new Date().toISOString(),
  },
  {
    id: 'usr-student-01',
    email: 'student@universalai.in',
    password: 'Password123!',
    fullName: 'Student Account',
    role: 'student',
    department: 'Batch 2023-2027',
    designation: 'Student',
    avatarInitials: 'ST',
    lastLoginAt: new Date().toISOString(),
  },
];
