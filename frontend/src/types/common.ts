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

export type AcademicCycle = string;

export type BatchCohort = string;

export const ACADEMIC_BATCHES: string[] = ['1st Year', '2nd Year', '3rd Year', '4th Year'];
