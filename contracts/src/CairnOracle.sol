// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @dev Read-only subset of the Chainlink AggregatorV3Interface.
interface AggregatorV3Interface {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80);
}

/// @notice Two immutable USD price sources with individual freshness checks.
contract CairnOracle {
    error InvalidSource();
    error UnusablePrice(address asset);
    error SequencerUnavailable();

    struct Source {
        AggregatorV3Interface feed;
        uint32 maxAge;
        uint8 decimals;
    }
    mapping(address => Source) public sources;
    AggregatorV3Interface public immutable sequencer;
    uint256 public constant GRACE = 1 hours;

    /// @param uptime Zero disables the uptime check for environments without a published feed.
    constructor(address[2] memory assets, address[2] memory feeds, uint32[2] memory ages, address uptime) {
        if (assets[0] == assets[1] || feeds[0] == feeds[1]) revert InvalidSource();
        for (uint256 i; i < 2; ++i) {
            AggregatorV3Interface feed = AggregatorV3Interface(feeds[i]);
            uint8 decimals = feed.decimals();
            if (assets[i] == address(0) || ages[i] == 0 || decimals > 18) revert InvalidSource();
            sources[assets[i]] = Source(feed, ages[i], decimals);
        }
        sequencer = AggregatorV3Interface(uptime);
    }

    /// @return USD price per whole token in millionths. Fails closed on stale or invalid responses.
    function price(address asset) external view returns (uint256) {
        Source memory source = sources[asset];
        if (address(source.feed) == address(0)) revert InvalidSource();
        if (address(sequencer) != address(0)) {
            (, int256 status, uint256 since,,) = sequencer.latestRoundData();
            if (status != 0 || since == 0 || since >= block.timestamp || block.timestamp - since <= GRACE) {
                revert SequencerUnavailable();
            }
        }
        (uint80 round, int256 answer,, uint256 updated,) = source.feed.latestRoundData();
        if (
            round == 0 || answer <= 0 || updated == 0 || updated > block.timestamp
                || block.timestamp - updated > source.maxAge || source.feed.decimals() != source.decimals
        ) {
            revert UnusablePrice(asset);
        }
        // Reject values above $1 billion and prevent overflow before scaling.
        if (uint256(answer) > 1e27) revert UnusablePrice(asset);
        uint256 normalized = uint256(answer) * 1e6 / 10 ** source.decimals;
        if (normalized == 0 || normalized > 1e15) revert UnusablePrice(asset);
        return normalized;
    }
}
