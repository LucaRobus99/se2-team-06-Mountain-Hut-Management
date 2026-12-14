import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../src/app.js';
import { createTestDb } from '../helpers/dbHelper.js';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('AuthRoutes - Integration Tests (Extended Coverage)', () => {
  let db;
  let app;
  let agent;

  beforeEach(() => {
    db = createTestDb();
    app = createApp({ db });
    agent = request.agent(app);
  });

  afterEach(async () => {
    await db.close();
  });

  describe('POST /api/auth/login', () => {
    it('should successfully login with valid credentials from seed data', async () => {
      const response = await agent
        .post('/api/auth/login')
        .send({
          email: 'hiker@hut.test',
          password: 'password',
        });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('user');
      expect(response.body.user).toHaveProperty('email', 'hiker@hut.test');
      expect(response.body.user).toHaveProperty('role', 'hiker');
    });

    it('should return 401 Unauthorized when logging in with an incorrect password', async () => {
      const response = await agent
        .post('/api/auth/login')
        .send({
          email: 'hiker@hut.test',
          password: 'wrongpassword',
        });

      expect(response.status).toBe(401);
    });

    it('should return 401 Unauthorized when logging in with a non-existent email', async () => {
      const response = await agent
        .post('/api/auth/login')
        .send({
          email: 'nonexistent@hut.test',
          password: 'password',
        });

      expect(response.status).toBe(401);
    });

    it('should return 400 Bad Request when login body fields are missing or invalid format', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({ email: 'not-an-email', password: '' });

      expect(response.status).toBe(400);
      expect(response.body.error).toHaveProperty('code', 'VALIDATION_ERROR');
    });
  });

  describe('POST /api/auth/logout', () => {
    it('should successfully log out an authenticated user and invalidate the session', async () => {
      const loginResponse = await agent
        .post('/api/auth/login')
        .send({
          email: 'hiker@hut.test',
          password: 'password',
        });

      expect(loginResponse.status).toBe(200);

      const logoutResponse = await agent.post('/api/auth/logout');
      expect([200, 204]).toContain(logoutResponse.status);

      const meAfterLogout = await agent.get('/api/auth/me');
      expect(meAfterLogout.status).toBe(401);
    });

    it('should reject unauthenticated logout requests', async () => {
      const response = await request(app).post('/api/auth/logout');
      expect(response.status).toBe(401);
    });
  });

  describe('POST /api/auth/register', () => {
    it('should successfully register a new hiker and sign them in', async () => {
      const newHiker = {
        name: 'New Hiker',
        email: 'newhiker@hut.test',
        phone: '+393331234567',
        password: 'Password123!',
      };

      const response = await agent
        .post('/api/auth/register')
        .send(newHiker);

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('user');
      expect(response.body.user).toHaveProperty('email', 'newhiker@hut.test');
      expect(response.body.user).toHaveProperty('role', 'hiker');

      const meRes = await agent.get('/api/auth/me');
      expect(meRes.status).toBe(200);
      expect(meRes.body.user).toHaveProperty('email', 'newhiker@hut.test');
    });

    it('should return a validation error (400) when registration body is invalid', async () => {
      const invalidHiker = {
        name: '',
        email: 'invalid-email',
      };

      const response = await request(app)
        .post('/api/auth/register')
        .send(invalidHiker);

      expect(response.status).toBe(400);
      expect(response.body.error).toHaveProperty('code', 'VALIDATION_ERROR');
    });

    it('should propagate error when registering an already existing email', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Duplicate Hiker',
          email: 'hiker@hut.test',
          phone: '+393331234567',
          password: 'Password123!',
        });

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
    });
  });

  describe('GET /api/auth/me', () => {
    it('should return the currently authenticated user profile', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'hiker@hut.test', password: 'password' });

      const response = await agent.get('/api/auth/me');

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('user');
      expect(response.body.user).toHaveProperty('email', 'hiker@hut.test');
    });

    it('should return 401 Unauthorized when trying to access /me without being logged in', async () => {
      const unauthAgent = request.agent(app);
      const response = await unauthAgent.get('/api/auth/me');

      expect(response.status).toBe(401);
      expect(response.body.error).toHaveProperty('code', 'UNAUTHENTICATED');
    });
  });

  describe('PATCH /api/auth/me & Profile Management', () => {
    it('should successfully update hiker profile details', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'hiker@hut.test', password: 'password' });

      const response = await agent
        .patch('/api/auth/me')
        .send({
          name: 'Hanna Updated',
          phone: '+393339999999',
          notes: 'Special notes',
          emergencyContact: 'Emergency Contact Person',
        });

      expect(response.status).toBe(200);
      expect(response.body.user).toHaveProperty('displayName', 'Hanna Updated');
    });

    it('should reject unauthenticated PATCH /api/auth/me', async () => {
      const response = await request(app)
        .patch('/api/auth/me')
        .send({ name: 'Unauthorized Update' });

      expect(response.status).toBe(401);
    });

    it('should forbid non-hiker roles on PATCH /api/auth/me', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'employee@hut.test', password: 'password' });

      const response = await agent
        .patch('/api/auth/me')
        .send({ name: 'Staff Attempt' });

      expect(response.status).toBe(403);
    });
  });

  describe('Avatar Endpoints (/api/auth/avatar)', () => {
    it('should return 404 when getting avatar for a user without profile photo', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'hiker@hut.test', password: 'password' });

      const response = await agent.get('/api/auth/avatar');
      expect(response.status).toBe(404);
    });

    it('should successfully upload, retrieve with security headers, and remove an avatar', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'hiker@hut.test', password: 'password' });

      const uploadRes = await agent
        .patch('/api/auth/avatar')
        .send({ imageData: TINY_PNG_DATA_URL });

      expect(uploadRes.status).toBe(200);
      expect(uploadRes.body.user).toHaveProperty('avatarUrl');

      const getRes = await agent.get('/api/auth/avatar');
      expect(getRes.status).toBe(200);
      expect(getRes.header['content-type']).toContain('image/png');
      expect(getRes.header['cache-control']).toContain('private');
      expect(getRes.header['cache-control']).toContain('no-store');
      expect(getRes.header['x-content-type-options']).toBe('nosniff');

      const deleteRes = await agent.delete('/api/auth/avatar');
      expect(deleteRes.status).toBe(200);

      const afterDeleteRes = await agent.get('/api/auth/avatar');
      expect(afterDeleteRes.status).toBe(404);
    });

    it('should forbid non-hiker roles on PATCH and DELETE /api/auth/avatar', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'employee@hut.test', password: 'password' });

      const patchRes = await agent
        .patch('/api/auth/avatar')
        .send({ imageData: TINY_PNG_DATA_URL });
      expect(patchRes.status).toBe(403);

      const deleteRes = await agent.delete('/api/auth/avatar');
      expect(deleteRes.status).toBe(403);
    });
  });

  describe('POST /api/auth/change-password', () => {
    it('should successfully update the password for an authenticated user', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'hiker@hut.test', password: 'password' });

      const response = await agent
        .post('/api/auth/change-password')
        .send({
          currentPassword: 'password',
          newPassword: 'NewSecurePassword123!',
        });

      expect(response.status).toBe(204);
    });

    it('should reject change-password when currentPassword is incorrect', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'hiker@hut.test', password: 'password' });

      const response = await agent
        .post('/api/auth/change-password')
        .send({
          currentPassword: 'wrong-current-password',
          newPassword: 'NewSecurePassword123!',
        });

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
    });
  });

  describe('Password Recovery (/forgot-password & /reset-password)', () => {
    it('should return 204 for forgot-password even for non-existent emails', async () => {
      const existingRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'hiker@hut.test' });
      expect(existingRes.status).toBe(204);

      const unknownRes = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'unknown@hut.test' });
      expect(unknownRes.status).toBe(204);
    });

    it('should reject reset-password with an invalid or missing token', async () => {
      const response = await request(app)
        .post('/api/auth/reset-password')
        .send({ token: 'invalid-or-expired-token', newPassword: 'NewPassword123!' });

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(response.status).toBeLessThan(500);
    });
  });
});