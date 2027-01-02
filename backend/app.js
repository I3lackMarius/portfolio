import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import portfolioRoutes from './routes/portfolioRoutes.js';
import authRoutes from './routes/authRoutes.js';
import siteContentRoutes from './routes/siteContentRoutes.js';
import errorHandler from './middleware/error.js';

const app = express();

app.use(helmet());
app.use(cors());
// OAuth callbacks carry a short-lived authorization code and state in the URL.
// Suppress application logging of all OAuth routes; never print these values.
app.use(morgan('dev', { skip: (req) => req.path.toLowerCase().startsWith('/api/auth/google-') }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => {
  res.json({ message: 'Portfolio API is running' });
});

app.use('/api/content', siteContentRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/auth', authRoutes);
app.use(errorHandler);

export default app;