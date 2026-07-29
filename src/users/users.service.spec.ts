import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { DatabaseService } from '../database/database.service';
import { UpdateUserDto } from './dto/users.dto';

const SESSION_USER_ID = '42';

describe('UsersService.updateUser', () => {
  let service: UsersService;
  let update: jest.Mock;

  const profile: UpdateUserDto = {
    firstName: 'Ada',
    lastName: 'Lovelace',
    playdek_name: 'ada',
    phone: '555',
    preferredGamingPlatform: 'Playdek',
    preferredGameDuration: 'Long',
    city: 3,
    country: 7,
  };

  beforeEach(async () => {
    update = jest.fn().mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: DatabaseService, useValue: { users: { update } } },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('updates the account the session belongs to', async () => {
    await service.updateUser(SESSION_USER_ID, profile);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: BigInt(SESSION_USER_ID) } }),
    );
  });

  it('ignores an email supplied in the request body', async () => {
    const spoofed = { ...profile, email: 'victim@example.com' } as UpdateUserDto;

    await service.updateUser(SESSION_USER_ID, spoofed);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: BigInt(SESSION_USER_ID) } }),
    );
  });

  it('never identifies the account by email', async () => {
    await service.updateUser(SESSION_USER_ID, profile);

    expect(update.mock.calls[0][0].where).not.toHaveProperty('email');
  });

  it('writes the submitted profile fields', async () => {
    await service.updateUser(SESSION_USER_ID, profile);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          first_name: 'Ada',
          last_name: 'Lovelace',
          playdek_name: 'ada',
          phone_number: '555',
          preferred_gaming_platform: 'Playdek',
          preferred_game_duration: 'Long',
          city_id: 3,
          country_id: 7,
        }),
      }),
    );
  });

  it('leaves the email column alone', async () => {
    await service.updateUser(SESSION_USER_ID, profile);

    expect(update.mock.calls[0][0].data).not.toHaveProperty('email');
  });

  it('reports failure when the write throws', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    update.mockRejectedValue(new Error('no such user'));

    await expect(service.updateUser(SESSION_USER_ID, profile)).resolves.toEqual({
      success: false,
      error: 'Failed to update user',
    });
  });
});

describe('UsersService.updateUser with a Discord User ID', () => {
  let service: UsersService;
  let update: jest.Mock;

  const profile: UpdateUserDto = {
    firstName: 'Ada',
    lastName: 'Lovelace',
  };

  const submitted = (discord_user_id: string): UpdateUserDto => ({
    ...profile,
    discord_user_id,
  });

  const writtenData = () => update.mock.calls[0][0].data;

  beforeEach(async () => {
    update = jest.fn().mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: DatabaseService, useValue: { users: { update } } },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('stores a snowflake as a number', async () => {
    await service.updateUser(SESSION_USER_ID, submitted('123456789012345678'));

    expect(writtenData().discord_user_id).toEqual(BigInt('123456789012345678'));
  });

  it('accepts the shortest and the longest snowflake', async () => {
    await service.updateUser(SESSION_USER_ID, submitted('1'.repeat(17)));
    await service.updateUser(SESSION_USER_ID, submitted('9'.repeat(20)));

    expect(update.mock.calls[0][0].data.discord_user_id).toEqual(BigInt('1'.repeat(17)));
    expect(update.mock.calls[1][0].data.discord_user_id).toEqual(BigInt('9'.repeat(20)));
  });

  it('ignores surrounding whitespace', async () => {
    await service.updateUser(SESSION_USER_ID, submitted('  123456789012345678  '));

    expect(writtenData().discord_user_id).toEqual(BigInt('123456789012345678'));
  });

  it('clears the column when the value is empty', async () => {
    await service.updateUser(SESSION_USER_ID, submitted('   '));

    expect(writtenData().discord_user_id).toBeNull();
  });

  it('leaves the column alone when the key is absent', async () => {
    await service.updateUser(SESSION_USER_ID, profile);

    expect(writtenData().discord_user_id).toBeUndefined();
  });

  it('clears the column when the value is null', async () => {
    await service.updateUser(SESSION_USER_ID, { ...profile, discord_user_id: null });

    expect(writtenData().discord_user_id).toBeNull();
  });

  it.each([
    ['too short', '1234567890123456'],
    ['too long', '123456789012345678901'],
    ['not a number', '12345678901234567a'],
    ['a user name', 'ada#1234'],
  ])('rejects a value that is %s', async (_case, value) => {
    await expect(service.updateUser(SESSION_USER_ID, submitted(value))).rejects.toThrow(
      'Discord User ID must be 17 to 20 digits',
    );
  });

  it('writes nothing when the value is invalid', async () => {
    await expect(service.updateUser(SESSION_USER_ID, submitted('nope'))).rejects.toThrow();

    expect(update).not.toHaveBeenCalled();
  });
});

describe('UsersService.getUserById', () => {
  let service: UsersService;
  let findFirst: jest.Mock;

  const row = {
    id: BigInt(SESSION_USER_ID),
    first_name: 'Ada',
    last_name: 'Lovelace',
    playdek_name: 'ada',
    email: 'ada@example.com',
    discord_user_id: BigInt('123456789012345678'),
    phone_number: null,
    last_login_at: null,
    preferred_gaming_platform: null,
    preferred_game_duration: null,
    timezone_id: null,
    cities: null,
    countries: null,
  };

  const buildService = async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: DatabaseService,
          useValue: {
            users: { findFirst },
            ratings_history: { findFirst: jest.fn().mockResolvedValue(null) },
          },
        },
      ],
    }).compile();

    return module.get<UsersService>(UsersService);
  };

  beforeEach(async () => {
    findFirst = jest.fn().mockResolvedValue(row);
    service = await buildService();
  });

  it('returns the Discord User ID as a string', async () => {
    const user = await service.getUserById(SESSION_USER_ID);

    expect(user.discord_user_id).toBe('123456789012345678');
  });

  it('returns no Discord User ID when the column is empty', async () => {
    findFirst.mockResolvedValue({ ...row, discord_user_id: null });

    const user = await service.getUserById(SESSION_USER_ID);

    expect(user.discord_user_id).toBeUndefined();
  });
});

describe('UsersService.updatePassword', () => {
  let service: UsersService;
  let findUnique: jest.Mock;
  let update: jest.Mock;

  const passwords = {
    currentPassword: 'old-password',
    newPassword: 'new-password',
    confirmPassword: 'new-password',
  };

  beforeEach(async () => {
    findUnique = jest.fn().mockResolvedValue({ id: BigInt(SESSION_USER_ID), password: 'hashed' });
    update = jest.fn().mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: DatabaseService, useValue: { users: { findUnique, update } } },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('finds the account by id rather than by email', async () => {
    await service.updatePassword(SESSION_USER_ID, passwords);

    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: BigInt(SESSION_USER_ID) } }),
    );
  });

  it('rejects a confirmation that does not match', async () => {
    const mismatched = { ...passwords, confirmPassword: 'something-else' };

    await expect(service.updatePassword(SESSION_USER_ID, mismatched)).resolves.toEqual({
      success: false,
      error: 'New passwords do not match',
    });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('rejects a wrong current password without writing', async () => {
    await expect(service.updatePassword(SESSION_USER_ID, passwords)).resolves.toEqual({
      success: false,
      error: 'Current password is incorrect',
    });
    expect(update).not.toHaveBeenCalled();
  });
});
