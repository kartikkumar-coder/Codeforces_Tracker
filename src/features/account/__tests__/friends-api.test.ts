import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cfApi } from '@/shared/api/api';

const axiosMocks = vi.hoisted(() => {
  const client = {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  };

  return {
    client,
    create: vi.fn(() => client),
    isAxiosError: vi.fn((error: unknown) => {
      if (typeof error !== 'object' || error === null) return false;
      return 'isAxiosError' in error && error.isAxiosError === true;
    }),
  };
});

vi.mock('axios', () => ({
  default: {
    create: axiosMocks.create,
    isAxiosError: axiosMocks.isAxiosError,
  },
}));

function makeAxiosError(
  status: number,
  detail: string | ReadonlyArray<{ readonly msg: string }>
) {
  return {
    isAxiosError: true,
    message: 'Request failed with status code ' + status,
    code: 'ERR_BAD_REQUEST',
    response: {
      status,
      data: { detail },
    },
  };
}

function makeFriendUserWire() {
  return {
    handle: 'friend',
    email: 'friend@example.com',
    vk_id: 'vk-1',
    open_id: 'open-1',
    first_name: 'First',
    last_name: 'Last',
    country: 'Finland',
    city: 'Helsinki',
    organization: 'Example Org',
    contribution: 12,
    rank: 'specialist',
    rating: 1500,
    max_rank: 'master',
    max_rating: 1900,
    last_online_time_seconds: 123,
    registration_time_seconds: 456,
    friend_of_count: 7,
    avatar: 'avatar.jpg',
    title_photo: 'title.jpg',
  };
}

beforeEach(() => {
  axiosMocks.client.get.mockReset();
  axiosMocks.client.post.mockReset();
  axiosMocks.client.delete.mockReset();
});

describe('CFApi friend transport', () => {
  it('test_get_user_friends_maps_an_unresolved_entry_without_a_user', async () => {
    axiosMocks.client.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          owner_handle: 'owner',
          friends: [
            { handle: 'resolved-friend', status: 'resolved', user: makeFriendUserWire() },
            { handle: 'missing-friend', status: 'unresolved', user: null },
          ],
          count: 2,
          limit: 50,
        },
      },
    });

    const list = await cfApi.listFriends('account-a');

    expect(axiosMocks.client.get).toHaveBeenCalledWith('/auth/friends', { headers: { 'X-Account-Id': 'account-a' } });
    expect(list.friends).toHaveLength(2);
    expect(list.friends[0]?.status).toBe('resolved');
    expect(list.friends[0]?.user?.handle).toBe('friend');
    expect(list.friends[1]?.handle).toBe('missing-friend');
    expect(list.friends[1]?.status).toBe('unresolved');
    expect(list.friends[1]?.user).toBeUndefined();
  });

  it('test_get_user_friends_maps_every_codeforces_profile_field', async () => {
    axiosMocks.client.get.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          owner_handle: 'owner',
          friends: [
            { handle: 'friend', status: 'resolved', user: makeFriendUserWire() },
          ],
          count: 1,
          limit: 50,
        },
      },
    });

    const list = await cfApi.listFriends('account-a');

    expect(axiosMocks.client.get).toHaveBeenCalledWith('/auth/friends', { headers: { 'X-Account-Id': 'account-a' } });
    expect(list.friends[0]?.user).toEqual({
      handle: 'friend',
      email: 'friend@example.com',
      vkId: 'vk-1',
      openId: 'open-1',
      firstName: 'First',
      lastName: 'Last',
      country: 'Finland',
      city: 'Helsinki',
      organization: 'Example Org',
      contribution: 12,
      rank: 'specialist',
      rating: 1500,
      maxRank: 'master',
      maxRating: 1900,
      lastOnlineTimeSeconds: 123,
      registrationTimeSeconds: 456,
      friendOfCount: 7,
      avatar: 'avatar.jpg',
      titlePhoto: 'title.jpg',
    });
  });

  it('test_get_user_friends_does_not_use_the_frontend_get_cache', async () => {
    axiosMocks.client.get
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            owner_handle: 'owner',
            friends: [],
            count: 0,
            limit: 50,
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            owner_handle: 'owner',
            friends: [{ handle: 'new-friend', status: 'resolved' }],
            count: 1,
            limit: 50,
          },
        },
      });

    const first = await cfApi.listFriends('account-a');
    const second = await cfApi.listFriends('account-a');

    expect(axiosMocks.client.get).toHaveBeenCalledTimes(2);
    expect(axiosMocks.client.get).toHaveBeenCalledWith('/auth/friends', { headers: { 'X-Account-Id': 'account-a' } });
    expect(first.friends).toHaveLength(0);
    expect(second.friends[0]?.handle).toBe('new-friend');
  });

  it('test_add_user_friend_posts_the_validated_body_and_maps_the_response', async () => {
    axiosMocks.client.post.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          owner_handle: 'owner',
          friend: {
            handle: 'friend',
            status: 'resolved',
            user: makeFriendUserWire(),
          },
          count: 1,
          limit: 50,
        },
      },
    });

    const result = await cfApi.addFriend('account-a', '  friend  ');

    expect(axiosMocks.client.post).toHaveBeenCalledTimes(1);
    expect(axiosMocks.client.post).toHaveBeenCalledWith('/auth/friends', {
      friend_handle: 'friend',
    }, { headers: { 'X-Account-Id': 'account-a' } });
    expect(result).toEqual({
      ownerHandle: 'owner',
      friend: {
        handle: 'friend',
        status: 'resolved',
        user: {
          handle: 'friend',
          email: 'friend@example.com',
          vkId: 'vk-1',
          openId: 'open-1',
          firstName: 'First',
          lastName: 'Last',
          country: 'Finland',
          city: 'Helsinki',
          organization: 'Example Org',
          contribution: 12,
          rank: 'specialist',
          rating: 1500,
          maxRank: 'master',
          maxRating: 1900,
          lastOnlineTimeSeconds: 123,
          registrationTimeSeconds: 456,
          friendOfCount: 7,
          avatar: 'avatar.jpg',
          titlePhoto: 'title.jpg',
        },
      },
      count: 1,
      limit: 50,
    });
  });

  it('test_remove_user_friend_deletes_by_path_without_a_body_and_maps_the_response', async () => {
    axiosMocks.client.delete.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          owner_handle: 'owner',
          friend_handle: 'friend',
          count: 0,
          limit: 50,
        },
      },
    });

    const result = await cfApi.removeFriend('account-a', '  friend  ');

    expect(axiosMocks.client.delete).toHaveBeenCalledTimes(1);
    expect(axiosMocks.client.delete).toHaveBeenCalledWith('/auth/friends/friend', { headers: { 'X-Account-Id': 'account-a' } });
    expect(axiosMocks.client.delete).not.toHaveBeenCalledWith(
      '/auth/friends/friend',
      expect.objectContaining({ data: expect.anything() })
    );
    expect(result).toEqual({
      ownerHandle: 'owner',
      friendHandle: 'friend',
      count: 0,
      limit: 50,
    });
  });

  it('test_friend_mutation_errors_are_mapped_to_actionable_messages', async () => {
    const addErrorCases = [
      {
        status: 409,
        detail: 'Friend is already in this application-level list.',
        message: 'This handle is already in the application-level friend list.',
      },
      {
        status: 409,
        detail: 'Friend list limit reached (50). Remove a friend before adding another.',
        message: 'Friend list limit reached (50). Remove a friend before adding another.',
      },
      {
        status: 400,
        detail: 'A handle cannot be added to its own application-level friend list.',
        message: 'You cannot add your own handle.',
      },
      {
        status: 404,
        detail: 'Codeforces user not found.',
        message: 'User not found. Please check the handle.',
      },
      {
        status: 422,
        detail: [{ msg: 'Handle must contain 1 to 24 characters.' }],
        message: 'Enter a valid Codeforces handle.',
      },
    ] as const;

    for (const errorCase of addErrorCases) {
      axiosMocks.client.post.mockRejectedValueOnce(
        makeAxiosError(errorCase.status, errorCase.detail)
      );
      await expect(
        cfApi.addFriend('account-a', 'friend')
      ).rejects.toThrow(errorCase.message);
    }

    axiosMocks.client.delete.mockRejectedValueOnce(
      makeAxiosError(404, 'Friend is not in this application-level list.')
    );
    await expect(
      cfApi.removeFriend('account-a', 'friend')
    ).rejects.toThrow('This handle is not in the application-level friend list.');
  });
});

describe('CFApi stats cache', () => {
  it('test_get_user_stats_does_not_cache_a_failed_response', async () => {
    axiosMocks.client.get
      .mockResolvedValueOnce({
        headers: {},
        data: { success: false, error: 'Stats unavailable' },
      })
      .mockResolvedValueOnce({
        headers: {},
        data: { success: false, error: 'Stats unavailable' },
      });

    await expect(cfApi.getUserStats('failed-stats-owner')).rejects.toThrow(
      'Stats unavailable'
    );
    await expect(cfApi.getUserStats('failed-stats-owner')).rejects.toThrow(
      'Stats unavailable'
    );

    expect(axiosMocks.client.get).toHaveBeenCalledTimes(2);
  });
});
