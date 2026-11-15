import app from '../app.js';
import connectDB from '../config/database.js';
import { createVercelHandler } from '../vercelHandler.js';

export default createVercelHandler({ app, connectDB });
