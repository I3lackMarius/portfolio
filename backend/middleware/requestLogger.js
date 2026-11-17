import morgan from 'morgan';

morgan.token('safe-route', (req) =>
  typeof req.route?.path === 'string' ? req.route.path : '[unmatched]',
);

export const requestLogger = (stream = process.stdout) =>
  morgan(':method :safe-route :status :response-time ms', { stream });
