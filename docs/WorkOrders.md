# ezboss | Work orders from start to finish

## 1. Find the job before creating one

Estimate or invoice → Work order (WO) → Crew tasks

1. An estimate describes the proposed work. A work order tells the crew what to do. A purchase order (PO) tells a supplier what you need. Each has its own number.
2. Example used throughout this guide — replace a faucet. The estimate lists one faucet and labor for removal, installation and testing.
3. Open Work Orders. Search by customer, WO number or estimate number. Check the address and source document. If the job exists, open it and skip to step 3.
4. ezboss reuses the WO for the same owner and source record. A separate invoice may have a different record ID. Check for an existing job before using that invoice.

## 2. Choose one starting route

Manual creation → OR acceptance → Same WO lookup

1. From the document — open the estimate or invoice and choose Create Work Order. If you see View Work Order, use it. Manual creation can precede client acceptance. Verify authorization before dispatching.
2. From Work Orders — choose New Work Order. Search by estimate number, invoice number or customer. Select the document, check the address and Labor Tasks to Import, then confirm creation. Manual creation still needs a source.
3. By customer link — the customer opens the shared estimate and accepts it. Search Work Orders for the estimate number after acceptance.
4. By customer account — the customer opens the estimate in the client portal and accepts it. The manager verifies the resulting WO in Work Orders.
5. By recorded approval — when the customer already approved outside ezboss, use the estimate approval form. Enter the real approver, date and evidence or reason. Save and check the WO.
6. The API also handles a change of client status to accepted. This is a separate software route. Do not change status just to create a job. A purchasing retry can also create a missing WO, as described in step 9.

## 3. Check materials and buy only what is missing

Check inventory → Order shortage → Receive and verify

1. Open Material Readiness. Compare each product, tool and quantity with the job. Confirm ambiguous manual lines as either materials or tasks. Check physical stock separately.
2. A newly created WO gets a linked draft PO. It can be empty when there is no shortage. Review it before buying. A draft does not confirm delivery.
3. For the faucet, if one is needed and one is already available or on order, check its location or expected delivery first. If none is covered, select the verified product and click Purchase (1).
4. Review the quantity. Choose Add to an existing pending PO and then Add to purchase order, or choose Create new PO and then Create purchase order. Tools and unlinked entries cannot be bought through this picker.
5. In purchasing, check supplier and quantities, place the order and record what actually arrives. Return to Material Readiness and confirm readiness. For partial delivery, leave missing items outstanding.
6. Task progress is separate from readiness. Completion checks product stock and can fail if stock is short. Job quantities are deducted on completion. Surplus stays in inventory.

## 4. Give each employee a clear assignment

Workers → Assign specific tasks → Verify schedule

1. Open Task List and expand the labor groups. Labor can become several saved steps or a single task. Check for missing work before assigning anyone.
2. Open Workers. Add or link the employee, or send an invitation if needed. Select the worker and assign the relevant task rows. Save and reopen to verify.
3. Example — assign removal and installation to Ana and the final leak check to Luis. Tell Luis when installation is ready. Both use the same WO.
4. Set the visit date, shift times and time zone in scheduling. Save the reason when prompted. Ask each worker to verify the job and shift. Cancelling a visit only changes the schedule.

## 5. Employee guide • complete your own tasks

My assigned work → Add photo → Complete task

1. Sign in using your assigned account. If invited, follow the invitation first. In My assigned work choose the job. Check the customer, address and Schedule. Use Refresh jobs if missing.
2. If attendance is enabled, clock in at the start of your shift. Record breaks and resume when you return. Time records and task checkmarks are separate.
3. Read Assigned tasks. For example, Luis checks the installed faucet for leaks. If there is a leak, leave the task open and tell the manager what failed.
4. When finished, use Add photo if available and evidence is needed. Check that the photo appears on the right task. Select Complete task once and wait for Completed and the time.
5. Employees cannot undo a completed task. If you tapped the wrong row, tell the manager the WO number and task name. If saving failed, use Reload tasks to check first, then Retry failed action if still needed.
6. Clock Out when finished if attendance is enabled. Check My attendance history. Report any unfinished work. The manager handles final approval.

## 6. Manager guide • record verified work

Task List → Check finished rows → Review

1. If the manager performed or verified the work, open Task List, expand the labor group and click the completion control beside each finished step. Confirm the completed count increases.
2. For a mixed crew, leave employee checkmarks in place. Mark only remaining verified steps. Manager entries may lack employee attribution. Use the employee route when individual credit matters.
3. No completed tasks usually means Preparation (Pending). Some finished means In Progress. All finished sends a nonempty list to Review. A single task can go straight to Review.
4. Before approval, undo an incorrect checkmark in Task List. Recheck it after correction. An empty list cannot advance.

## 7. Inspect, approve and close

Review → Approve as … → Complete Job

1. Open Needs management review in Work Orders. Select the WO and find Completion & Review. Compare the work, task evidence and photos with the agreed scope.
2. If everything passes, select Approve as followed by the displayed account name. Check Manager approval and Approval history. The job can still say Review after approval.
3. Select Complete Job. Wait for Job completed and verify Completed in the list. If approval was already recorded, verify it is current before closing.
4. Client acceptance authorizes the estimate. Manager approval signs off the finished work. Receiving a PO, clocking out and finishing the last task do not close the WO.

## 8. Send approved work back for correction

Request revisions → Redo selected tasks → Review again

1. For an approved job needing correction, choose Request revisions. Enter a reason such as “Leak at handle during inspection” and select at least one completed task. Confirm.
2. The previous approval clears. Verify the reopened steps and assignments. Have the worker correct the issue, add fresh evidence and complete those steps again.
3. When all steps are done, repeat step 7. Check the revision count and approval history. For a job already marked Completed, check inventory with the office before reopening.

## 9. When something looks wrong

Stop → Check saved state → Resume once

1. No tasks — check the source for labor or a manual line needing classification. Correct the authorized scope and reopen the WO. The dashboard attempts to sync when loading. Compare the actual rows before proceeding.
2. Missing assignment — verify the linked employee, task selection and permissions. Refresh the job list. If a change conflict appears, reopen the latest version before repeating the missing action.
3. Cannot close — check unfinished tasks, current approval and available product stock. If a PO was received, verify the correct inventory item and quantity.
4. Purchasing retry — generating purchases from an approved estimate can also create a missing WO. Check both lists before retrying. A normal standalone PO is not a job completion action.
5. This guide follows the local source code. No live account, purchase, invitation or job change was used to test it.

## 10. Guide and source file locations



1. docs/WorkOrders.html
2. docs/WorkOrders.md
3. NewEzBoss/src/pages/workOrders/components/WorkOrderDashboard.tsx
4. NewEzBoss/src/pages/employee/views/EmployeeTaskList.tsx
5. ezboss-api/src/routes/workOrders.ts
6. ezboss-api/src/services/workOrderCreation.ts
7. ezboss-api/src/services/generateFromEstimate.ts
8. ezboss-api/src/services/workOrderLifecycle.ts

## 11. Code problems found during review

These findings come from reading NewEzBoss and ezboss-api. The checks below are proposed tests for a test environment. No fixes or live tests were performed.

### 1. A work order with no tasks cannot reach Review

The manual creation screen allows a document without labor. If no confirmed tasks result, approval requires at least one completed task and the order stays open.

- **Check** — Create a materials-only order with no manual lines. Mark the materials ready and check whether the manager can finish the job.
- **Suggested fix** — Warn before creation and offer a way to add a real task. If materials-only orders are valid, define a separate completion rule for them.
- **Source** — `NewEzBoss/src/pages/workOrders/components/ManualWorkOrderModal.tsx` and `ezboss-api/src/services/workOrderApprovals.ts:5`.

### 2. Retrying a purchase can create a work order

The purchasing retry calls `generateFromEstimate`, which creates or retrieves a work order before processing shortages. An approved estimate without a WO can gain both a WO and an initial draft PO during a purchasing retry.

- **Check** — Start with an approved estimate that has no WO. Retry purchase generation and compare the WO and PO lists before and after.
- **Suggested fix** — Route purchasing-only retries through `generateProcurementForEstimate`. Test that retries preserve the WO count and avoid duplicate purchases.
- **Source** — `ezboss-api/src/routes/purchaseOrders.ts:581–590` and `ezboss-api/src/services/generateFromEstimate.ts:124–132,217`.

### 3. A revision request can reopen a completed job

The revision handler checks for current approval and completed tasks but lacks a closed-status check. Completion retains the approval, so a revision can reopen tasks after inventory has been deducted.

- **Check** — Complete an approved test job. Request revisions for one finished task using the current version. Inspect status, approval history and inventory before and after.
- **Suggested fix** — Reject revisions on closed jobs in the API and disable the action in the dashboard. If reopening is intended, define how stock is reconciled and test that closing again cannot deduct it twice.
- **Source** — `ezboss-api/src/routes/workOrders.ts:185–193,237–243,248–271`.

### 4. A failed estimate refresh can leave old work instructions on screen

When synchronization fails, the dashboard fetches the saved WO without warning the user that recent estimate changes may be missing.

- **Check** — Change an estimate, simulate a failed sync while allowing the saved WO to load, and compare the displayed tasks with the revised estimate.
- **Suggested fix** — Show a visible warning and a retry button. Keep the warning until the latest scope is verified.
- **Source** — `NewEzBoss/src/pages/workOrders/components/WorkOrderDashboard.tsx:137–139`.
