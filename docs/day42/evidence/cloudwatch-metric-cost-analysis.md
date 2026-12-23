### CloudWatch Custom Metrics and Dimension Cost Review

Reviewed all four ADOT collector configurations against the actual Prometheus metric definitions.

| Service | Selected metric names | Dimension set |
|---|---:|---|
| Backend API | 7 | `service` |
| Tracking service | 5 | `service` |
| Carrier mock | 1 | `service`, `status_class` |
| Carrier tracking worker | 2 | `service` |
| **Total** | **15** | |

**Dimension and cost analysis:**

- Backend API, tracking service, and carrier tracking worker use one `service` dimension set each.
- Carrier mock uses `service` and `status_class`. Its code allows five status-class values: `2xx`, `3xx`, `4xx`, `5xx`, and `other`.
- Therefore, the configuration allows up to **19 distinct custom metric identities**, assuming all selected metrics are published and all five carrier status classes occur.
- `dimension_rollup_option: NoDimensionRollup` avoids additional dimension roll-up combinations.
- Three histogram metrics are defined in application code but are not selected for EMF export:
  - `shiphub_tracking_event_processing_duration_seconds`
  - `shiphub_webhook_processing_duration_seconds`
  - Any other unselected histogram metrics identified in the collector configurations.
- CloudWatch costs can include custom metric usage, EMF log ingestion, and log storage. The application metrics log group is configured with 30-day retention.

**Evidence limitation:** These figures describe configured metric selections and possible dimension combinations. They do not prove that all metrics were successfully published or establish actual AWS billing usage.