import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// findBy*/waitFor default to 1s. Coverage instrumentation (and the 220ms
// availability debounce in EditBookingForm) can push the first render past
// that, so allow more time; passing tests still resolve as soon as they can.
configure({ asyncUtilTimeout: 5000 });
