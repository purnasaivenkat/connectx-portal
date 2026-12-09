/**
 * Shared API Response & Query Contracts
 * Aligned across ConnectX Admin Portal, Student Portal, and Node.js + Express Backend.
 */

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  timestamp: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ApiError {
  success: false;
  code: string;
  message: string;
  details?: Record<string, unknown>;
  statusCode: number;
}

export interface PaginationParams {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

export type AcademicCycle = '2025-26' | '2026-27' | '2027-28';

export type BatchCohort = '2023-2027' | '2024-2028' | '2025-2029';

export const ACADEMIC_BATCHES: BatchCohort[] = ['2023-2027', '2024-2028', '2025-2029'];
