import { describe, expect, it } from "vitest";
import { createCourseSchema } from "./course";

describe("createCourseSchema", () => {
  it("validates a valid course with students", () => {
    const res = createCourseSchema.safeParse({
      code: "CS101",
      name: "Intro to CS",
      default_lat: 12.9716,
      default_lng: 77.5946,
      default_radius_m: 150,
      strict_roster: true,
      students: [
        {
          roll_no: "CS001",
          college_email: "cs001@veltech.edu.in",
          full_name: "Aarav",
          phone: "9999999999",
          extra: { Section: "A" },
        },
      ],
    });
    expect(res.success).toBe(true);
  });

  it("rejects out-of-range coordinates", () => {
    const res = createCourseSchema.safeParse({
      code: "CS101",
      name: "Intro to CS",
      default_lat: 120,
      default_lng: 77.5946,
    });
    expect(res.success).toBe(false);
  });

  it("rejects student emails outside @veltech.edu.in", () => {
    const res = createCourseSchema.safeParse({
      code: "CS101",
      name: "Intro to CS",
      default_lat: 12.9716,
      default_lng: 77.5946,
      students: [{ roll_no: "CS001", college_email: "student@gmail.com" }],
    });
    expect(res.success).toBe(false);
  });
});