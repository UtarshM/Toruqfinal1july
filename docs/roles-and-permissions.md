# Roles and permissions (staging, 22/12/2026)

Read from the staging site. The live site may differ a little. Super Admin can do everything and is left out of the tables.

**Works?** ✅ = the app really checks this permission. ❌ = it is only a name in the list and changes nothing today.

## Roles

| Role | Permissions | Real staff on staging |
|---|---|---|
| Super Admin | 122 | 3 |
| HR Manager | 106 | 1 |
| Manager | 73 | 2 |
| Sales Executive | 20 | 1 |
| RTO Executive | 13 | 0 |
| CRM Executive | 10 | 1 |
| Field Executive | 10 | 0 |
| Viewer | 10 | 0 |
| Claims Executive | 9 | 0 |
| Loan Executive | 8 | 0 |
| Accountant | 7 | 0 |

## Permissions by area

Columns: HR = HR Manager, Mgr = Manager, Sales = Sales Executive, RTO = RTO Executive, CRM = CRM Executive, Field = Field Executive, View = Viewer, Claims = Claims Executive, Loan = Loan Executive, Acc = Accountant.

### Accounting (old)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `accounting.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `accounting.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Accounts / Hisab

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `accounts.create_entry` | ✅ | ● | ● |  |  |  |  |  |  |  | ● |
| `accounts.delete_entry` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `accounts.edit_entry` | ❌ | ● | ● |  |  |  |  |  |  |  | ● |
| `accounts.export` | ❌ | ● | ● |  |  |  |  |  |  |  | ● |
| `accounts.manage_salary` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `accounts.view` | ✅ | ● | ● |  |  |  |  |  |  |  | ● |
| `accounts.view_reports` | ✅ | ● | ● |  |  |  |  |  |  |  | ● |

### Attendance (old)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `attendance.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `attendance.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Login

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `auth.biometric_enable` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `auth.login` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `auth.logout` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `auth.otp_request` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `auth.otp_verify` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `auth.pin_setup` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `auth.reset_access` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `auth.session_manage` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Claims

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `claims.create` | ✅ | ● | ● |  |  |  |  |  | ● |  |  |
| `claims.delete` | ✅ | ● |  |  |  |  |  |  |  |  |  |
| `claims.edit` | ✅ | ● | ● |  |  |  |  |  | ● |  |  |
| `claims.update_status` | ✅ | ● | ● |  |  |  |  |  | ● |  |  |
| `claims.upload_documents` | ✅ | ● |  |  |  |  |  |  | ● |  |  |
| `claims.view` | ✅ | ● | ● |  |  |  |  | ● | ● |  |  |

### CRM customers

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `crm.create` | ✅ | ● | ● | ● |  | ● |  |  |  |  |  |
| `crm.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `crm.edit` | ❌ | ● | ● | ● |  | ● |  |  |  |  |  |
| `crm.manage_followups` | ✅ | ● | ● | ● |  | ● |  |  |  |  |  |
| `crm.view` | ✅ | ● | ● | ● |  | ● | ● | ● |  |  |  |
| `crm.view_revenue` | ✅ | ● | ● |  |  | ● |  |  |  |  |  |

### Customers (old)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `customer.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `customer.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Dashboard

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `dashboard.export` | ❌ | ● | ● |  |  |  |  |  |  |  |  |
| `dashboard.view_admin` | ✅ | ● |  |  |  |  |  |  |  |  |  |
| `dashboard.view_agent` | ❌ | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |
| `dashboard.view_manager` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `dashboard.view_self` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `dashboard.view_team` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Data correction / documents

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `data.approve_changes` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `data.create` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `data.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `data.edit` | ❌ | ● | ● |  |  |  |  |  |  |  |  |
| `data.manage_documents` | ✅ | ● | ● |  |  |  |  |  | ● |  |  |
| `data.view` | ✅ | ● | ● | ● |  |  |  |  |  |  |  |

### Driving licence

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `dl.create` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `dl.delete` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `dl.edit` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `dl.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Documents (old)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `document.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `document.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Employees (old)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `employee.create` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `employee.delete` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `employee.edit` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `employee.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Fitness

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `fitness.create` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `fitness.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `fitness.edit` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `fitness.track_payment` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `fitness.update_status` | ❌ | ● | ● |  |  |  |  |  |  |  |  |
| `fitness.view` | ✅ | ● | ● |  |  |  |  | ● |  |  |  |

### HR

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `hr.create` | ❌ | ● | ● |  |  |  |  |  |  |  |  |
| `hr.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `hr.edit` | ❌ | ● | ● |  |  |  |  |  |  |  |  |
| `hr.manage_attendance` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `hr.manage_leave` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `hr.view` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `hr.view_performance` | ❌ | ● | ● |  |  |  |  |  |  |  |  |

### Tally

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `integration.tally_export` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `integration.tally_status` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Inventory (not used)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `inventory.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `inventory.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Invoices (not used)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `invoice.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `invoice.post` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `invoice.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Job cards (not used)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `jobcard.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `jobcard.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Leads / customers

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `lead.assign` | ✅ | ● | ● | ● |  |  |  |  |  |  |  |
| `lead.change_status` | ✅ | ● | ● | ● |  |  |  |  |  |  |  |
| `lead.create` | ✅ | ● | ● | ● |  |  | ● |  |  |  |  |
| `lead.delete` | ✅ | ● |  |  |  |  |  |  |  |  |  |
| `lead.edit` | ✅ | ● | ● | ● |  |  | ● |  |  |  |  |
| `lead.export` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `lead.import` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `lead.view` | ✅ | ● | ● | ● | ● | ● | ● | ● | ● | ● |  |

### Leave (old)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `leave.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `leave.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Loan inquiries

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `loan_inquiry.create` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `loan_inquiry.delete` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `loan_inquiry.edit` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `loan_inquiry.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Loans

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `loan.create` | ✅ | ● | ● |  |  |  |  |  |  | ● |  |
| `loan.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `loan.edit` | ✅ | ● | ● |  |  |  |  |  |  | ● |  |
| `loan.track_conversion` | ❌ | ● | ● |  |  |  |  |  |  | ● |  |
| `loan.update_status` | ❌ | ● | ● |  |  |  |  |  |  | ● |  |
| `loan.view` | ✅ | ● | ● |  |  |  |  | ● |  | ● |  |

### Notifications

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `notification.configure` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `notification.manage` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `notification.send` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `notification.view` | ❌ | ● | ● | ● | ● | ● | ● | ● | ● | ● | ● |

### Payments (not used)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `payment.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `payment.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Payroll (old)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `payroll.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `payroll.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Policies

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `policy.approve` | ✅ |  |  |  |  |  |  |  |  |  |  |
| `policy.create` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `policy.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `policy.edit` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `policy.view` | ✅ | ● | ● |  |  |  |  |  |  |  |  |

### Products (not used)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `product.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `product.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Quotations

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `quotation.create` | ✅ | ● | ● | ● |  |  |  |  |  |  |  |
| `quotation.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `quotation.edit` | ❌ | ● | ● | ● |  |  |  |  |  |  |  |
| `quotation.generate_pdf` | ✅ | ● | ● | ● |  |  |  |  |  |  |  |
| `quotation.share` | ✅ | ● | ● | ● |  |  |  |  |  |  |  |
| `quotation.view` | ✅ | ● | ● | ● |  |  |  | ● |  |  |  |
| `quotations.approve` | ❌ | ● |  |  |  |  |  |  |  |  |  |

### Rate calculator

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `rate.calculate` | ✅ |  |  |  |  |  |  |  |  |  |  |
| `rate.configure_tables` | ✅ |  |  |  |  |  |  |  |  |  |  |
| `rate.edit_rules` | ✅ |  |  |  |  |  |  |  |  |  |  |
| `rate.export` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `rate.manage_addons` | ✅ |  |  |  |  |  |  |  |  |  |  |
| `rate.view` | ✅ |  |  |  |  |  |  |  |  |  |  |

### Reports

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `report.accounting` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `report.attendance` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `report.mmr` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `report.sales` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Roles

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `role.assign_permissions` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `role.create` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `role.delete` | ✅ | ● |  |  |  |  |  |  |  |  |  |
| `role.edit` | ✅ | ● |  |  |  |  |  |  |  |  |  |
| `role.manage_users` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `role.view` | ✅ | ● |  |  |  |  |  |  |  |  |  |

### RTO

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `rto.create` | ✅ | ● | ● |  | ● |  |  |  |  |  |  |
| `rto.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `rto.edit` | ❌ | ● | ● |  | ● |  |  |  |  |  |  |
| `rto.track_payment` | ❌ | ● | ● |  | ● |  |  |  |  |  |  |
| `rto.update_status` | ❌ | ● | ● |  | ● |  |  |  |  |  |  |
| `rto.view` | ✅ | ● | ● |  | ● |  |  | ● |  |  |  |

### Sales (not used)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `sales.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `sales.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Service (not used)

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `service.manage` | ❌ |  |  |  |  |  |  |  |  |  |  |
| `service.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### Settings

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `settings.manage` | ✅ | ● |  |  |  |  |  |  |  |  |  |
| `settings.view` | ❌ |  |  |  |  |  |  |  |  |  |  |

### System

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `system.audit_logs_view` | ✅ | ● |  |  |  |  |  |  |  |  |  |
| `system.settings_manage` | ❌ | ● |  |  |  |  |  |  |  |  |  |

### Templates

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `template.create` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `template.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `template.edit` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `template.view` | ✅ | ● | ● |  |  |  |  |  |  |  |  |

### Users / staff

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `users.create` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `users.delete` | ✅ | ● |  |  |  |  |  |  |  |  |  |
| `users.edit` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `users.view` | ✅ | ● | ● |  |  |  |  |  |  |  |  |

### Vahan

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `vahan.create` | ❌ | ● | ● |  | ● |  |  |  |  |  |  |
| `vahan.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `vahan.edit` | ❌ | ● | ● |  | ● |  |  |  |  |  |  |
| `vahan.track_payment` | ❌ | ● | ● |  | ● |  |  |  |  |  |  |
| `vahan.update_status` | ❌ | ● | ● |  | ● |  |  |  |  |  |  |
| `vahan.view` | ❌ | ● | ● |  | ● |  |  | ● |  |  |  |

### Visits

| Permission | Works? | HR | Mgr | Sales | RTO | CRM | Field | View | Claims | Loan | Acc |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `visit.create` | ✅ | ● | ● | ● |  | ● | ● |  |  |  |  |
| `visit.delete` | ❌ | ● |  |  |  |  |  |  |  |  |  |
| `visit.edit` | ✅ | ● | ● |  |  |  |  |  |  |  |  |
| `visit.manage_followups` | ❌ | ● | ● | ● |  |  | ● |  |  |  |  |
| `visit.track_location` | ❌ | ● |  |  |  |  | ● |  |  |  |  |
| `visit.view` | ✅ | ● | ● | ● |  | ● | ● |  |  |  |  |

## Totals

- 169 permissions in the list. **66 really work**, 103 change nothing.
- Checked by the app but missing from the list: `whatsapp.send`, `data.approve`, `report.view`.
- Extra per-person permissions given on staging: none.
