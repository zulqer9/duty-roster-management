# DUTY ROSTER MANAGEMENT SYSTEM
## MASTER PRODUCT BLUEPRINT

**Version:** 2.0  
**Status:** Requirements Locked  
**Product Stage:** Functional MVP → Beta → Production  
**Primary Authority:** This document is the Source of Truth for product requirements and business rules.

---

# 1. PROJECT OVERVIEW

## 1.1 Product Objective

একটি intelligent, automated Duty Roster Management System তৈরি করতে হবে, যার মাধ্যমে একটি প্রতিষ্ঠানের Employee Duty Schedule তৈরি, পরিচালনা, পরিবর্তন, যাচাই, সংরক্ষণ ও প্রকাশ করা যাবে।

সিস্টেমের মূল উদ্দেশ্য:

- Monthly Duty Roster তৈরি করা।
- Employee-দের মধ্যে Duty Distribution ভারসাম্যপূর্ণ রাখা।
- Night Duty Allocation স্বয়ংক্রিয় করা।
- Monthly D/o, N/o ও Personal Reserved D/o আলাদাভাবে পরিচালনা করা।
- Leave ও Training অনুযায়ী Duty Adjust করা।
- Roster Shuffle ও Manual Editing করা।
- Master ও Running Roster পরিচালনা করা।
- Employee Availability দেখা।
- Excel ও PDF Report তৈরি করা।
- Admin-এর Manual Work ও Calculation কমানো।

সিস্টেমটি শুধু একটি Calendar বা Spreadsheet Viewer হবে না। এটি হবে একটি Rule-driven Roster Management Application।

## 1.2 Users & Scale

- Admin: ১ জন
- Public Viewers: আনুমানিক ৩০ জন
- Employees: পরিবর্তনশীল সংখ্যা
- Public Access: No Login Required
- Admin Access: Authentication Required
- Initial Development: Local
- Final Access: Public Online Application

## 1.3 Core Permission Model

| Feature | Admin | Public Viewer |
|---|---|---|
| Full Roster View | Yes | Yes |
| Employee Profile | Yes | Yes |
| Other Employee Status | Yes | Yes |
| Duty / Off / D/o / N/o | Yes | Yes |
| Availability View | Yes | Yes |
| Employee Management | Yes | No |
| Leave Management | Yes | No |
| Roster Generation | Yes | No |
| Shuffle / Editing | Yes | No |
| Master Approval | Yes | No |
| Running Roster Editing | Yes | No |
| Exchange / Replacement Management | Yes | No |
| System Configuration | Yes | No |
| Admin Audit Information | Yes | No |

Public Viewer কোনো Roster পরিবর্তন করতে পারবে না এবং Exchange Request Submit করতে পারবে না।

Public-এর জন্য Roster Data উন্মুক্ত থাকবে, কিন্তু Admin Credentials, Security Settings ও গোপন Administrative Information প্রকাশ করা যাবে না।

---

# 2. PRODUCT SCOPE

## 2.1 Required Features

1. Organization Configuration
2. Employee Management
3. Calendar Management
4. Government Holiday Management
5. Shift & Staffing Configuration
6. Leave Management
7. Training Management
8. Night Duty Allocation
9. General Duty Allocation
10. Monthly D/o Management
11. N/o Management
12. Personal Reserved D/o Management
13. Duty Balance Ledger
14. Automatic Roster Generation
15. Smart Shuffle
16. Manual Roster Editing
17. Assignment Locking
18. Undo / Redo
19. Master Roster
20. Running Roster
21. Revision History
22. Duty Exchange / Replacement
23. Employee Profile
24. Availability Suggestion
25. Admin Dashboard
26. Public Roster Interface
27. Excel Export
28. PDF Export
29. Audit Log
30. Backup & Recovery
31. Validation & Conflict Detection

## 2.2 Explicitly Out of Scope

- Fingerprint Hardware Integration
- Fingerprint Software Integration
- Payroll Management
- Full Annual Leave Balance Management
- Employee Login / Individual Editing
- Public Exchange Request Submission
- Unnecessary Microservices
- Complex Enterprise Infrastructure

---

# 3. EMPLOYEE MANAGEMENT

## 3.1 Employee Data

প্রতিটি Employee-এর জন্য থাকবে:

- Unique Employee ID
- Name
- Designation / Department (যদি প্রয়োজন হয়)
- Active / Inactive Status
- Duty Eligibility
- Night Duty Eligibility
- Leave / Training Restrictions
- Initial Monthly D/o Balance
- Personal Reserved D/o Records
- Historical Duty Records

## 3.2 Rules

- Employee ID Unique হতে হবে।
- Inactive Employee নতুন Roster Allocation-এ অংশ নেবে না।
- Inactive Employee-এর Historical Records সংরক্ষিত থাকবে।
- Historical Records Delete করা যাবে না।
- Eligibility পরিবর্তন হলে ভবিষ্যৎ Allocation-এ তা প্রযোজ্য হবে।
- Approved Historical Roster-এর মূল তথ্য পরিবর্তন করা যাবে না।

---

# 4. CALENDAR & HOLIDAY MANAGEMENT

## 4.1 Calendar

সিস্টেম মাস অনুযায়ী স্বয়ংক্রিয়ভাবে নির্ধারণ করবে:

- 28 / 29 / 30 / 31 Days
- Weekday
- Friday
- Government Holiday
- Month Start / End
- Previous / Next Month

## 4.2 Government Holiday

Admin Government Holiday Add, Edit ও Remove করতে পারবেন।

## 4.3 Friday + Government Holiday

Friday এবং Government Holiday একই তারিখে পড়লে দুটি পৃথক D/o Entitlement গণনা হবে।

উদাহরণ:

- Friday Entitlement = 1
- Government Holiday Entitlement = 1
- Total Entitlement = 2

দুটি Entitlement এক করে ফেলা যাবে না।

---

# 5. SHIFT & STAFFING

## 5.1 Shift Codes

| Shift | Code |
|---|---|
| Morning | স |
| Evening | বি |
| Night | রা |

## 5.2 Initial Default Staffing

- Morning: 8
- Evening: 3
- Night: 3

এগুলো প্রাথমিক Default। Fixed বা Immutable Staffing Rule নয়।

Admin প্রয়োজন অনুযায়ী Staffing Configuration পরিবর্তন করতে পারবেন।

Night Staffing Dynamic হবে। প্রতি রাতে ৩ জন Fixed নয়।

সিস্টেম Employee Count ও Duty Balance বিবেচনা করে Night Staffing নির্ধারণ করবে।

---

# 6. LEAVE & TRAINING

## 6.1 Supported Restrictions

- Short Leave
- Long Leave
- Annual Leave
- Training
- Other Admin-defined Restrictions

## 6.2 Short Leave & Night Sequence

কোনো Employee-এর Night Duty Sequence-এর মধ্যে Short Leave পড়লে:

1. পরবর্তী Employee সামনে এগিয়ে এসে Slot পূরণ করবে।
2. পরবর্তী Sequence Slot-গুলো ধারাবাহিকভাবে Forward Shift হবে।
3. Sequence-এর শেষ Slot-এ Leave নেওয়া Employee-কে রাখা হবে।
4. Original Sequence সংরক্ষিত থাকবে।
5. পরিবর্তনের History সংরক্ষিত থাকবে।
6. Leave, N/o, D/o এবং Rest Constraints ভাঙা যাবে না।

যদি পরবর্তী Employee-ও Unavailable থাকে, সিস্টেম পরবর্তী Eligible Employee খুঁজবে। কোনো Valid Candidate না থাকলে Conflict দেখাবে।

## 6.3 Long Leave

- Long Leave Employee ওই মাসের Night Duty Allocation থেকে বাদ থাকবে।
- Leave Period-এ কোনো Duty দেওয়া যাবে না।
- Eligible Employee Count পুনরায় হিসাব করতে হবে।

## 6.4 Annual Leave

Annual Leave এবং Monthly D/o আলাদা বিষয়।

Annual Leave Friday বা Government Holiday D/o Entitlement নয়।

MVP-তে Full Annual Leave Balance System প্রয়োজন নেই।

## 6.5 Training

Training Period অনুযায়ী Employee-এর Duty Eligibility বন্ধ বা সীমিত করতে হবে।

---

# 7. NIGHT DUTY ALLOCATION ENGINE

## 7.1 Approved Formula

**N = (D × S) ÷ E**

Where:

- N = Average Monthly Night Duty per Eligible Employee
- D = Total Days in Month
- S = Employees Required per Night
- E = Total Eligible Employees

## 7.2 Dynamic S

S Fixed নয়।

সিস্টেম Employee Count ও Duty Balance বিবেচনা করে Dynamic Night Staffing নির্ধারণ করবে।

৩ জন বা ৪ জন, যে Staffing Configuration-এ Distribution বেশি Balanced হয়, সেটি নির্বাচন করার উপযোগী Algorithm তৈরি করতে হবে।

সুনির্দিষ্ট Dynamic S Selection Formula এখনো নির্ধারিত নয়। AI Agent-কে Algorithm Design করতে হবে এবং তার Assumption, Calculation ও Test Result Document করতে হবে।

কোনো Fixed Minimum 3 বা Fixed Maximum সংখ্যা Hardcode করা যাবে না।

## 7.3 Integer Allocation

প্রতিটি Employee-এর Night Duty পূর্ণসংখ্যা হতে হবে।

উদাহরণ:

- D = 30
- S = 3
- E = 20
- Total Slots = 90
- Average = 4.5

Valid Allocation:

- ১০ জন = ৪টি
- ১০ জন = ৫টি

মোট = ৯০টি Slot।

## 7.4 Mandatory Next-Month Adjustment

এটি Mandatory Rule।

চলতি মাসে কোনো Employee Standard Allocation-এর তুলনায় ১টি বেশি Night Duty করলে পরের মাসে তাকে অবশ্যই ১টি কম Night Duty দিতে হবে।

উদাহরণ:

| Employee | Current Month | Next Month Adjustment |
|---|---:|---:|
| A | 5 | -1 |
| B | 5 | -1 |
| C | 4 | No extra-night adjustment |

Adjustment-এর Reference হবে শুধু আগের মাস।

এই Rule অন্য কোনো Mandatory Constraint ভেঙে প্রয়োগ করা যাবে না।

যদি Adjustment, Staffing, Eligibility ও Coverage Requirement একসঙ্গে পূরণ করা অসম্ভব হয়, সিস্টেম Conflict দেখাবে। Silent Rule Violation করা যাবে না।

## 7.5 Night Sequence

- Night Duty Sequence সংরক্ষণ করতে হবে।
- Employee Eligibility যাচাই করতে হবে।
- Short Leave হলে Forward-Shifting Rule প্রয়োগ করতে হবে।
- Long Leave Employee বাদ থাকবে।
- Manual Edit-এর পরও Sequence History রাখতে হবে।
- N/o ও D/o Rules রক্ষা করতে হবে।

## 7.6 Night Duty Block

Night Duty ধারাবাহিকভাবে একাধিক দিন হতে পারে।

কোনো নির্দিষ্ট Block Length এখনো অনুমোদিত নয়।

সিস্টেমকে Block Configuration ও Validation সমর্থন করতে হবে। অজানা Fixed Limit Hardcode করা যাবে না।

---

# 8. D/O, N/O & BALANCE

## 8.1 Monthly D/o Entitlement

Monthly D/o = Total Fridays + Total Government Holidays.

একই তারিখে Friday ও Government Holiday হলে দুটি Entitlement গণনা হবে।

## 8.2 Personal Reserved D/o

Monthly Entitlement-এর বাইরের D/o Employee-এর নিজস্ব Personal Reserved D/o।

এটি Monthly D/o Balance-এর সঙ্গে কখনো মেশানো যাবে না।

দুটি পৃথক Ledger থাকবে:

1. Monthly D/o Entitlement / Balance
2. Personal Reserved D/o

Personal Reserved D/o-এর Earn / Consume Accounting Rule অনুমোদিত নয়। তাই নিজে থেকে কোনো Accounting Formula বানানো যাবে না।

## 8.3 N/o → D/o

Night Duty-এর পর:

- পরবর্তী দিন = N/o
- তার পরের দিন = D/o

এটি Mandatory Sequence।

## 8.4 Balance Ledger

প্রতিটি Employee-এর জন্য:

- Monthly D/o Entitlement
- Actual Monthly D/o
- Carry Forward
- Personal Reserved D/o
- Night Duty Count
- General Duty Count
- Historical Adjustment

Monthly D/o Carry Forward এবং Excess D/o Adjustment-এর নির্দিষ্ট Accounting Formula এখনো সম্পূর্ণ নির্ধারিত নয়। AI Agent-কে এগুলো Configurable/Unresolved Rule হিসেবে রাখতে হবে।

---

# 9. GENERAL DUTY ALLOCATION

Morning ও Evening Duty Fair Distribution করতে হবে।

সিস্টেম বিবেচনা করবে:

- Employee Eligibility
- Employee Availability
- Leave / Training
- Night Duty
- N/o / D/o
- Daily Staffing Requirement
- Existing Duty History
- Shift-wise Duty Count

General Duty Balance-এর Exact Mathematical Formula অনুমোদিত নয়।

সিস্টেমকে অন্তত Total Duty Count, Shift-wise Duty Count ও Historical Distribution সংরক্ষণ করতে হবে।

কোনো অনুমানভিত্তিক Formula-কে Confirmed Business Rule বলা যাবে না।

---

# 10. AUTOMATIC ROSTER GENERATION

## 10.1 Generation Workflow

1. Month Select
2. Employee Eligibility Check
3. Leave / Training Check
4. Calendar & Holiday Calculation
5. Night Staffing Calculation
6. Night Duty Allocation
7. N/o / D/o Generation
8. Morning Duty Allocation
9. Evening Duty Allocation
10. Balance Calculation
11. Conflict Detection
12. Completeness Validation
13. Draft Generation
14. Admin Review
15. Approval / Publishing

## 10.2 Mandatory Validation

- Daily Staffing Requirement
- Employee Eligibility
- Leave / Training Conflict
- Duplicate Duty
- N/o / D/o Sequence
- Night Duty Fairness
- Locked Assignments
- Missing Assignment
- Invalid Date / Shift

Roster অসম্পূর্ণ হলে সিস্টেম তা স্পষ্টভাবে দেখাবে।

## 10.3 Draft

প্রথমে Draft Roster তৈরি হবে।

Admin Review শেষে Approve করবেন।

Draft এবং Approved Roster আলাদা থাকবে।

---

# 11. SHUFFLE & MANUAL EDITING

Admin-এর জন্য:

- Shuffle All
- Individual Employee Shuffle
- Date-wise Shuffle
- Shift-wise Shuffle
- Date Range Shuffle
- Lock / Unlock Employee
- Lock / Unlock Date
- Manual Assignment
- Replacement
- Undo / Redo
- Before / After Preview
- Conflict Detection

Shuffle কখনো Mandatory Rule ভাঙতে পারবে না।

Shuffle ব্যর্থ হলে Failure Reason দেখাতে হবে।

---

# 12. MASTER & RUNNING ROSTER

## 12.1 Master Roster

Master Roster হলো পরবর্তী মাসের Official Plan।

- চলতি মাসের ২০ তারিখের মধ্যে পরবর্তী মাসের Master প্রস্তুত করতে হবে।
- ২০ তারিখ পর্যন্ত Admin Edit করতে পারবেন।
- Review শেষে Approve করতে হবে।
- Approval-এর পর Immutable Snapshot হবে।
- Approved Master সরাসরি Overwrite করা যাবে না।
- পরিবর্তনের প্রয়োজন হলে নতুন Revision তৈরি করতে হবে।

## 12.2 Running Roster

Running Roster হলো Operational Roster।

- Approved Master থেকে তৈরি হবে।
- Admin প্রয়োজন অনুযায়ী পরিবর্তন করতে পারবেন।
- প্রতিটি পরিবর্তনের Version History থাকবে।
- Master বনাম Running Comparison থাকবে।
- Daily Running Roster Export করা যাবে।

## 12.3 Changes

সাধারণ Duty Change আগের দিন জানানো হবে।

একই দিনে Change কেবল Extreme Emergency-তে করা যাবে।

প্রতিটি Change-এর Reason, Actor ও Timestamp সংরক্ষণ করতে হবে।

## 12.4 Comparison

দেখাতে হবে:

- Employee
- Date
- Shift
- Original Assignment
- Updated Assignment
- Change Reason
- Changed By
- Timestamp

---

# 13. DUTY EXCHANGE & REPLACEMENT

Public Viewer Exchange Request Submit করতে পারবে না।

Admin Exchange ও Replacement পরিচালনা করবেন।

Replacement Rules:

- Employee Eligible হতে হবে।
- Leave / Training Conflict থাকতে পারবে না।
- N/o / D/o ভাঙা যাবে না।
- Night Duty Fairness বিবেচনা করতে হবে।
- Assignment-এর আগে ও পরে Validation করতে হবে।

সম্ভব হলে Off থাকা Employee ব্যবহার করতে হবে।

Double Duty কখন অনুমোদিত হবে, তার সুনির্দিষ্ট Rule এখনো নির্ধারিত নয়। কোনো Double Duty Mandatory Rest বা N/o / D/o Rule ভাঙতে পারবে না। অস্পষ্ট ক্ষেত্রে Admin Confirmation ও Conflict Warning প্রয়োজন।

প্রতিটি Exchange / Replacement-এর History থাকবে।

---

# 14. EMPLOYEE PROFILE & PUBLIC INTERFACE

## 14.1 Public Roster

- Login ছাড়া Roster দেখা যাবে।
- সব Employee-এর Profile দেখা যাবে।
- Public Viewer কোনো Data Edit করতে পারবে না।
- Desktop ও Mobile Responsive হতে হবে।

## 14.2 Employee Profile

প্রতিটি Profile-এ:

- Employee Name
- Monthly Roster
- Morning / Evening / Night Duty
- Off
- D/o
- N/o
- Free / Available Days
- Monthly Duty Summary

## 14.3 Other Employee Status

কোনো Employee-এর Profile বা নির্দিষ্ট Date দেখলে অন্য Employee-দের Status দেখা যাবে।

উদাহরণ:

| Employee | Status |
|---|---|
| A | Night Duty |
| B | Morning Duty |
| C | Off |
| D | D/o |
| E | Free |

নির্দিষ্ট সময়ে কে Duty-তে, কে Off, কে D/o, কে Free তা স্পষ্টভাবে দেখা যাবে।

## 14.4 Availability

- Off = Available
- D/o = Available
- Assigned Duty = Not Available
- Leave / Training = Not Available

সিস্টেম Off ও D/o দিন Suggest করবে।

এই Suggestion নিজে থেকে কোনো Duty Assignment বা Exchange সম্পন্ন করবে না।

---

# 15. ADMIN DASHBOARD

Dashboard-এ:

- Current Month Roster
- Next Month Master
- Running Roster
- Active Employee Count
- Night Eligible Employee Count
- Daily Staffing Status
- Night Duty Distribution
- D/o Balance
- Leave / Training Overview
- Conflict Alerts
- Pending Changes
- Recent Activity
- Export Options

---

# 16. EXPORT & REPORTS

- Monthly Master Excel
- Monthly Running Excel
- Master PDF
- Running PDF
- Daily Duty Roster
- Employee-wise Monthly Report
- Night Duty Distribution
- D/o Balance Report
- Leave / Training Report
- Master vs Running Report
- Change History Report

Files Print-friendly ও Office-use উপযোগী হতে হবে।

---

# 17. SECURITY, AUDIT & DATA INTEGRITY

## 17.1 Authentication

- Admin Authentication বাধ্যতামূলক।
- Public Viewer No-login Read-only।
- Public Write Operation নিষিদ্ধ।
- Public API দিয়ে কোনো Edit সম্ভব হবে না।
- Secret ও Password Source Code-এ রাখা যাবে না।

## 17.2 Database Security

- Public Read Access সীমাবদ্ধ থাকবে প্রয়োজনীয় Roster Data-তে।
- Admin Write Access Authentication ও Authorization দিয়ে নিয়ন্ত্রিত হবে।
- Database-level Permission Enforce করতে হবে।
- Supabase Row Level Security ব্যবহার করতে হবে।
- Sensitive Administrative Information Public Query থেকে বাদ দিতে হবে।

## 17.3 Audit Log

প্রতিটি গুরুত্বপূর্ণ পরিবর্তনের:

- Actor
- Action
- Previous Value
- New Value
- Timestamp
- Reason

সংরক্ষণ করতে হবে।

## 17.4 Backup & Recovery

- Database Backup
- Roster Version Backup
- Historical Data Preservation
- Restore Mechanism
- Backup Validation

Critical Operation ব্যর্থ হলে আংশিক Data Update রেখে দেওয়া যাবে না।

---

# 18. SYSTEM ARCHITECTURE

## 18.1 Architecture Style

Modular Monolithic Application।

MVP-তে Microservices প্রয়োজন নেই।

একটি Central Database ও Shared Business Logic ব্যবহার করতে হবে।

## 18.2 Proposed Technology

| Layer | Technology |
|---|---|
| Frontend | Next.js |
| Language | TypeScript |
| Styling | Tailwind CSS |
| UI Components | shadcn/ui components |
| Backend | Next.js Server-side Logic |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Database Security | Supabase RLS |
| Documentation | Context7 + official documentation |
| Unit / Integration Tests | Vitest |
| E2E Tests | Playwright |
| Code Review |  |
| Version Control | Git + GitHub |
| Hosting | Managed Next.js-compatible hosting |

একটি ORM বা অতিরিক্ত Data Layer যোগ করার প্রয়োজন হলে Architecture Review-এর মাধ্যমে নির্বাচন করতে হবে। Supabase-এর Data Access এবং Database Migration-এর সঙ্গে conflict তৈরি করা যাবে না।

## 18.3 Logical Layers

1. Presentation Layer
2. Application / Use Case Layer
3. Business Logic Layer
4. Data Access Layer
5. Supabase Database Layer
6. Authentication & Authorization Layer
7. Validation & Audit Layer

## 18.4 Business Logic Isolation

Night Duty, General Duty, D/o, N/o, Shuffle এবং Balance Calculation-এর Logic UI Component-এর মধ্যে রাখা যাবে না।

এসব পৃথক Business Logic Module হিসেবে থাকবে।

একই Calculation একাধিক জায়গায় Duplicate করা যাবে না।

## 18.5 Suggested Module Structure

- `employees`
- `calendar`
- `holidays`
- `shifts`
- `leave`
- `training`
- `night-duty`
- `general-duty`
- `day-off`
- `balance`
- `roster-generation`
- `shuffle`
- `master-roster`
- `running-roster`
- `exchange`
- `availability`
- `reports`
- `audit`
- `auth`
- `shared-validation`

প্রতিটি Module-এর Input, Output ও Dependency Document করতে হবে।

---

# 19. CENTRAL DATA & MODULE DEPENDENCIES

সব Module একই Central Employee Identity, Calendar, Shift, Leave ও Roster Records ব্যবহার করবে।

কোনো Module নিজস্ব আলাদা Employee List বা Calendar তৈরি করতে পারবে না।

## 19.1 Dependency Flow

Employee Management
→ Calendar & Holiday
→ Shift & Staffing
→ Leave & Training
→ Night Duty Allocation
→ D/o / N/o Generation
→ General Duty Allocation
→ Roster Generation
→ Validation
→ Master Roster
→ Running Roster
→ Public Interface / Reports

Shuffle, Manual Editing ও Replacement সংশ্লিষ্ট Roster ও Validation Modules ব্যবহার করবে।

## 19.2 Historical Data

- Approved Master Snapshot
- Running Roster Versions
- Night Duty History
- Monthly D/o Ledger
- Personal Reserved D/o Records
- Duty Change History
- Audit Log

Historical Data অপরিবর্তিতভাবে সংরক্ষণ করতে হবে।

---

# 20. ADMIN WORKFLOW

## 20.1 Monthly Roster Creation

1. Admin পরবর্তী মাস Select করবেন।
2. Employee Eligibility যাচাই করবেন।
3. Leave / Training Update করবেন।
4. Holiday Calendar যাচাই করবেন।
5. Staffing Requirement যাচাই করবেন।
6. Generate Roster চালাবেন।
7. সিস্টেম Draft তৈরি করবে।
8. Admin Conflict ও Fairness Report দেখবেন।
9. প্রয়োজন হলে Shuffle / Manual Edit করবেন।
10. Validation চালাবেন।
11. Master Approve করবেন।
12. Running Roster তৈরি হবে।

## 20.2 Operational Change

1. Admin Running Roster Select করবেন।
2. Employee / Date / Shift Select করবেন।
3. Change / Replacement করবেন।
4. System Validation করবে।
5. Conflict থাকলে দেখাবে।
6. Valid হলে Save করবে।
7. Version History ও Audit Log তৈরি হবে।

---

# 21. TESTING REQUIREMENTS

## Calendar
- 28 / 29 / 30 / 31 Days
- Friday
- Government Holiday
- Overlapping Friday + Holiday

## Employee
- Active / Inactive
- Eligibility
- Leave
- Training
- Different Employee Counts

## Night Duty
- Integer Allocation
- Dynamic Staffing
- Previous Month Adjustment
- Long Leave Exclusion
- Short Leave Forward Shift
- Sequence Validation
- Infeasible Allocation

## General Roster
- Complete Generation
- Partial Generation
- Staffing Coverage
- Shuffle
- Manual Editing
- Locked Assignment

## Master / Running
- Approval
- Immutability
- Revision
- Running Copy
- Operational Change
- Comparison

## Public
- No Login
- Employee Profile
- Other Employee Status
- Read-only Permission
- Mobile Layout
- Sensitive Data Protection

## Data Integrity
- Duplicate Prevention
- Transaction Safety
- Backup
- Restore
- Historical Preservation

---

# 22. MVP DEVELOPMENT PHASES

| Phase | Scope |
|---|---|
| 0 | Environment & Repository |
| 1 | Foundation, Database, Auth |
| 2 | Employee, Calendar, Leave, Training |
| 3 | Night Duty & D/o / N/o Engine |
| 4 | General Duty & Roster Generation |
| 5 | Shuffle, Editing, Validation |
| 6 | Master / Running Roster |
| 7 | Public Interface & Employee Profile |
| 8 | Dashboard, Reports & Export |
| 9 | Audit, Backup, Security |
| 10 | End-to-End Testing & Beta |
| 11 | Online Deployment |

---

# 23. DEFINITION OF DONE

Project Complete বলা যাবে কেবল যখন:

- All Required Modules Functional।
- Central Data Architecture কার্যকর।
- Night Duty Allocation সঠিক।
- Mandatory Next-Month Adjustment কার্যকর।
- D/o / N/o Rules কার্যকর।
- Leave / Training Restrictions কার্যকর।
- Roster Generation Functional।
- Shuffle ও Manual Editing নিরাপদ।
- Master / Running Workflow Functional।
- Employee Profile Functional।
- Public Read-only Access Functional।
- Availability Suggestion Functional।
- Excel / PDF Export Functional।
- Audit Log Functional।
- Backup / Recovery Tested।
- Critical Test Cases Pass।
- Security Tests Pass।
- Mobile Responsiveness Verified।
- Local End-to-End Test Pass।
- Online Deployment Test Pass।

UI-তে Feature দেখা গেলেই Done নয়। Backend Logic, Database Persistence, Validation ও Automated Tests থাকতে হবে।

---

# 24. LOCKED BUSINESS RULES

1. Friday + Government Holiday = 2 D/o Entitlements.
2. Personal Reserved D/o আলাদা থাকবে।
3. Night Duty Formula = `(D × S) ÷ E`.
4. Night Duty Allocation Integer হবে।
5. Night Staffing Dynamic, Fixed 3 নয়।
6. Previous Month-এ Standard-এর চেয়ে ১টি Extra Night Duty হলে Next Month-এ অবশ্যই ১টি কম।
7. Long Leave Employee Night Allocation থেকে বাদ।
8. Short Leave-এ Night Sequence Forward Shift।
9. Night Duty → N/o → D/o।
10. Public Viewer সব Roster দেখতে পারবে।
11. Public Viewer শুধু Read-only।
12. Public Viewer Exchange Request করতে পারবে না।
13. শুধু Admin Edit ও Manage করবে।
14. Approved Master Immutable।
15. Running Roster Versioned।
16. Shuffle Mandatory Rule ভাঙবে না।
17. Historical Data Delete করা যাবে না।
18. Critical Change Audit Log-এ থাকবে।

# 25. UNRESOLVED RULES THAT MUST NOT BE INVENTED

নিচের বিষয়গুলো এখনো সম্পূর্ণ নির্ধারিত নয়:

- Dynamic Night Staffing-এর Exact Selection Algorithm
- Night Duty Block Length
- General Duty Balance-এর Exact Formula
- Monthly Excess D/o Adjustment
- Personal Reserved D/o Earn / Consume Accounting
- Double Duty-এর Detailed Permission & Compensation Rule

AI Agent-কে এগুলো আলাদা Decision/Assumption হিসেবে Document করতে হবে।

কোনো Unresolved Rule-কে নীরবে Locked Business Rule বানানো যাবে না।

---

# FINAL PRODUCT DIRECTIVE

এই Document হলো Product-এর Primary Source of Truth।

প্রতিটি Development Task-কে এই Blueprint-এর সঙ্গে Traceable হতে হবে।

Business Rule পরিবর্তন করতে হলে Explicit Approval প্রয়োজন।

কোনো Requirement বাদ দেওয়া যাবে না, কোনো Feature শুধু UI-তে Implement করা যাবে না, এবং কোনো অসম্পূর্ণ Feature Complete ঘোষণা করা যাবে না।

**Priority: Correctness → Data Integrity → Business Rule Compliance → Reliability → Usability → Performance → Visual Quality.**

The goal is a reliable, fully functional Duty Roster Management System, not a visually complete mockup.
