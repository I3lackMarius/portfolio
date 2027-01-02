import app from '../../backend/app.js';
import connectDB from '../../backend/config/database.js';
import { createVercelHandler } from '../../backend/vercelHandler.js';
import { shouldConnectAuthDatabase } from '../../backend/middleware/portalAuth.js';

export default createVercelHandler({ app, connectDB, shouldConnect: shouldConnectAuthDatabase });
