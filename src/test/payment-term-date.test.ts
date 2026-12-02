import { describe, expect, it } from "vitest";
import { calculatePaymentDueDate } from "@/lib/payment-term-date";

describe("calculatePaymentDueDate", () => {
  it("adds credit days after invoice date", () => {
    expect(
      calculatePaymentDueDate("2026-01-15", {
        name: "Net 30",
        payment_term_name: "Net 30",
        due_date_based_on: "Day(s) after invoice date",
        credit_days: 30,
        credit_months: null,
      }),
    ).toBe("2026-02-14");
  });

  it("adds credit days after the end of the invoice month", () => {
    expect(
      calculatePaymentDueDate("2026-01-15", {
        name: "EOM + 10",
        payment_term_name: "EOM + 10",
        due_date_based_on: "Day(s) after the end of the invoice month",
        credit_days: 10,
        credit_months: null,
      }),
    ).toBe("2026-02-10");
  });

  it("adds credit months after the end of the invoice month", () => {
    expect(
      calculatePaymentDueDate("2026-01-15", {
        name: "1 Month EOM",
        payment_term_name: "1 Month EOM",
        due_date_based_on: "Month(s) after the end of the invoice month",
        credit_days: null,
        credit_months: 1,
      }),
    ).toBe("2026-02-28");
  });

  it("returns empty string for invalid dates or unsupported rules", () => {
    expect(
      calculatePaymentDueDate("invalid", {
        name: "Net 30",
        payment_term_name: "Net 30",
        due_date_based_on: "Day(s) after invoice date",
        credit_days: 30,
        credit_months: null,
      }),
    ).toBe("");
  });
});
