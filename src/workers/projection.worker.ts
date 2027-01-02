import * as Comlink from 'comlink';

import { runComparison } from './runComparison';
import { runProjection } from './runProjection';

/** The worker entry point. The profile stays inside the browser (ADR 0002). */
Comlink.expose({ runProjection, runComparison });
