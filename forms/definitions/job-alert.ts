/**
 * Job alert form definition
 *
 * A candidate leaves an email address and a field of work, and hears when a
 * vacancy in that field opens. Placed on /werken-bij/job-alert, the lighter
 * conversion of a werken-bij section next to the application form.
 *
 * A submission becomes a job alert subscription (lib/job-alerts), and the
 * daily run mails a new vacancy to the subscribers of its field. The team is
 * told of each sign-up.
 * The field values match the fields of work of a werken-bij section; a
 * tenant with other fields overrides the options in its own copy.
 */

import type { FormDefinition } from "@/forms/types";

export const JOB_ALERT_FORM: FormDefinition = {
  key:   "job-alert",
  title: "Job alert",
  description: "Hear when a vacancy in your field opens.",

  fields: [
    {
      key:         "email",
      type:        "email",
      label:       "Email address",
      placeholder: "jane@example.com",
      validation: {
        required: true,
        email:    true,
      },
    },
    {
      key:   "field",
      type:  "select",
      label: "Field of work",
      options: [
        { value: "all",                 label: "Every field" },
        { value: "product-development", label: "Product & development" },
        { value: "marketing-strategy",  label: "Marketing & strategy" },
        { value: "customer-success",    label: "Customer success" },
      ],
    },
    {
      key:         "name",
      type:        "text",
      label:       "Your name",
      placeholder: "Jane Doe",
      validation: {
        maxLength: 120,
      },
    },
  ],

  action: {
    // The subscription itself is the record (lib/job-alerts/store.ts).
    storeSubmissions: false,
    notifyBackoffice: true,
    sendConfirmation: true,
    successMessage:   "You're on the list. We'll let you know when a vacancy in your field opens.",
  },

  emailRouting: {
    backoffice: {
      subject:      "New job alert: {{email}} ({{field}})",
      replyToField: "email",
    },
    confirmation: {
      emailField: "email",
      subject:    "Your job alert is set",
      body:
        "Hi,\n\n" +
        "You're on the list. We'll let you know when a vacancy in your field opens.\n\n" +
        "Best,\nThe team",
    },
  },
} as const;
