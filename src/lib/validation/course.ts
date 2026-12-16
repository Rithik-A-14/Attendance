import { z } from "zod";
import { isAllowedVeltechEmail } from "./email";

export const studentRowSchema = z.object({
  roll_no: z.string().trim().min(1, "Roll number is required").max(64),
  college_email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email")
    .refine(isAllowedVeltechEmail, "Only @veltech.edu.in email addresses are allowed")
    .nullable()
    .optional(),
  full_name: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  extra: z.record(z.string()).default({}),
});

export const createCourseSchema = z.object({
  code: z.string().trim().min(2, "Course code is required").max(32),
  name: z.string().trim().min(2, "Course name is required").max(120),
  default_lat: z.coerce.number().finite().min(-90).max(90),
  default_lng: z.coerce.number().finite().min(-180).max(180),
  default_radius_m: z.coerce.number().finite().int().min(10).max(5000).default(300),
  strict_roster: z.boolean().default(false),
  students: z.array(studentRowSchema).default([]),
});

export const updateCourseGeofenceSchema = z.object({
  default_lat: z.coerce.number().finite().min(-90).max(90),
  default_lng: z.coerce.number().finite().min(-180).max(180),
  default_radius_m: z.coerce.number().finite().int().min(10).max(5000),
});

export type CreateCourseInput = z.infer<typeof createCourseSchema>;
export type UpdateCourseGeofenceInput = z.infer<typeof updateCourseGeofenceSchema>;