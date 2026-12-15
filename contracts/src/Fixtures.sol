// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Permissionless faucet. No backing, no real asset, for isolated demonstrations only.
contract DemoToken is ERC20 {
    uint8 private immutable precision;

    constructor(string memory ticker, uint8 digits) ERC20(string.concat("Cairn test ", ticker), ticker) {
        precision = digits;
    }

    function decimals() public view override returns (uint8) {
        return precision;
    }

    function mint(address user, uint256 amount) external {
        _mint(user, amount);
    }
}

/// @notice Operator-reported test price. Never a source of real market data.
contract DemoFeed {
    error Unauthorized();
    address public immutable operator = msg.sender;
    uint8 public immutable decimals;
    uint80 private round;
    int256 private answer;
    uint256 private updated;

    constructor(int256 initial, uint8 digits) {
        decimals = digits;
        set(initial);
    }

    /// @notice Publish a new synthetic answer or refresh the timestamp.
    function set(int256 value) public {
        if (msg.sender != operator) revert Unauthorized();
        ++round;
        answer = value;
        updated = block.timestamp;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (round, answer, updated, updated, round);
    }
}
